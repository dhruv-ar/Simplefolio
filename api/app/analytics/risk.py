"""Bumpiness: "How wild is the ride?"

Yearly volatility, GARCH(1,1) current volatility versus its long-run level,
beta versus the market, the worst fall from a peak, and a one-month 95% Value
at Risk expressed in dollars per $1,000.
"""

from __future__ import annotations

import logging
import math
import warnings
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .track_record import max_drawdown
from .util import interp_score, weighted_mean

log = logging.getLogger(__name__)

TRADING_DAYS = 252
Z_95 = 1.6448536269514722  # one-sided 95% normal quantile


def log_returns(series: pd.Series) -> pd.Series:
    return np.log(series).diff().dropna()


def annualized_volatility(returns: pd.Series) -> float | None:
    """Standard deviation of daily returns scaled to one year."""
    if len(returns) < 20:
        return None
    return float(returns.std(ddof=1) * math.sqrt(TRADING_DAYS))


def beta(stock_returns: pd.Series, market_returns: pd.Series) -> float | None:
    """How much the stock tends to move when the market moves 1%."""
    joined = pd.concat([stock_returns, market_returns], axis=1, join="inner").dropna()
    if len(joined) < 60:
        return None
    s, m = joined.iloc[:, 0].to_numpy(), joined.iloc[:, 1].to_numpy()
    var = np.var(m, ddof=1)
    if var == 0:
        return None
    return float(np.cov(s, m, ddof=1)[0, 1] / var)


@dataclass
class GarchFit:
    """A fitted GARCH(1,1): h[t] = omega + alpha * e[t-1]^2 + beta * h[t-1] (daily variances)."""

    omega: float
    alpha: float
    beta: float
    long_run_variance: float
    next_variance: float  # forecast for the next trading day
    conditional_vol: pd.Series  # daily volatility on each past day
    method: str = "garch"  # "garch" or "ewma" (fallback)
    gamma: float = 0.0  # extra reaction to falls (GJR term); 0 for plain GARCH
    std_resid: np.ndarray | None = None  # past shocks divided by that day's volatility

    @property
    def persistence(self) -> float:
        # A fall adds `gamma` on top of `alpha`; falls happen about half the time.
        return self.alpha + self.beta + self.gamma / 2

    @property
    def current_vol_annual(self) -> float:
        return math.sqrt(self.next_variance * TRADING_DAYS)

    @property
    def long_run_vol_annual(self) -> float:
        return math.sqrt(self.long_run_variance * TRADING_DAYS)


def garch_variance_path(next_variance: float, long_run_variance: float, persistence: float, horizon: int) -> np.ndarray:
    """Expected daily variance for each of the next `horizon` days.

    For GARCH(1,1) the forecast decays geometrically toward the long-run level:
    h[t+k] = LR + persistence^(k-1) * (h[t+1] - LR).
    """
    k = np.arange(horizon)
    p = min(max(persistence, 0.0), 0.9999)
    return long_run_variance + (p**k) * (next_variance - long_run_variance)


def _ewma_fit(returns: pd.Series, lam: float = 0.94) -> GarchFit:
    r = returns - returns.mean()
    sample_var = float(r.var(ddof=1))
    var = (r**2).ewm(alpha=1 - lam, adjust=False).mean()
    next_var = lam * float(var.iloc[-1]) + (1 - lam) * float(r.iloc[-1] ** 2)
    # Mild mean reversion so long forecasts drift back to the sample level.
    alpha, b = 1 - lam, lam - 0.03
    prior = var.shift(1).fillna(sample_var)  # variance known before each day's move
    return GarchFit(
        omega=sample_var * (1 - alpha - b),
        alpha=alpha,
        beta=b,
        long_run_variance=sample_var,
        next_variance=next_var,
        conditional_vol=np.sqrt(var),
        method="ewma",
        std_resid=(r / np.sqrt(prior)).to_numpy(),
    )


def fit_garch(
    returns: pd.Series,
    max_obs: int = 1260,
    asymmetric: bool = False,
    shock_cap: float | None = None,
) -> GarchFit | None:
    """Fit GARCH(1,1) with the `arch` library; fall back to EWMA if it cannot converge.

    With `asymmetric=True` a GJR term is added, letting volatility react more
    to falls than to rises (the "leverage effect").
    """
    r = returns.dropna().tail(max_obs)
    if len(r) < 60:
        return None
    if len(r) < 250:
        return _ewma_fit(r)
    demeaned = (r - r.mean()) * 100.0  # percent units keep the optimiser well scaled
    try:
        from arch import arch_model

        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model = arch_model(demeaned, mean="Zero", vol="GARCH", p=1, o=1 if asymmetric else 0, q=1, rescale=False)
            res = model.fit(disp="off", show_warning=False)
        omega = float(res.params["omega"]) / 1e4
        alpha = float(res.params["alpha[1]"])
        b = float(res.params["beta[1]"])
        gamma = float(res.params["gamma[1]"]) if asymmetric else 0.0
        cond = res.conditional_volatility / 100.0
        if not (omega >= 0 and alpha >= 0 and b >= 0) or not np.isfinite(cond.iloc[-1]):
            raise ValueError("invalid GARCH parameters")
    except Exception as exc:
        log.info("GARCH fit failed (%s); using EWMA", exc)
        return _ewma_fit(r)

    persistence = alpha + b + gamma / 2
    resid = demeaned / 100.0
    sample_var = float(resid.var(ddof=1))
    long_run = omega / (1 - persistence) if persistence < 0.999 else sample_var
    last = float(resid.iloc[-1])
    last_vol = float(cond.iloc[-1])
    if shock_cap is not None:
        # One freak day (an earnings jump) should not dominate tomorrow's forecast.
        last = float(np.clip(last, -shock_cap * last_vol, shock_cap * last_vol))
    next_var = omega + (alpha + (gamma if last < 0 else 0.0)) * last**2 + b * last_vol**2
    return GarchFit(
        omega,
        alpha,
        b,
        long_run,
        next_var,
        cond,
        "gjr" if asymmetric else "garch",
        gamma=gamma,
        std_resid=(resid / cond).to_numpy(),
    )


def horizon_sigma(fit: GarchFit, days: int) -> float:
    """Volatility of the total log return over the next `days` trading days."""
    path = garch_variance_path(fit.next_variance, fit.long_run_variance, fit.persistence, days)
    return float(math.sqrt(path.sum()))


def value_at_risk(sigma_horizon: float, amount: float = 1000.0, z: float = Z_95) -> float:
    """Dollar loss that a rough period (worst 1 in 20) would cause on `amount`.

    Assumes log returns are normal with zero drift, a conservative choice over
    one month where drift is small next to volatility.
    """
    return float(amount * (1.0 - math.exp(-z * sigma_horizon)))


def histogram(stock: pd.Series, market: pd.Series, bins: int = 41) -> dict[str, list[float]]:
    """Daily-move distributions on shared bins, as fractions of days per bin."""
    limit = float(min(max(stock.abs().quantile(0.995), 0.02), 0.20))
    edges = np.linspace(-limit, limit, bins + 1)
    centers = (edges[:-1] + edges[1:]) / 2

    def share(r: pd.Series) -> list[float]:
        counts, _ = np.histogram(np.clip(r.to_numpy(), -limit, limit), bins=edges)
        return [round(float(c) / max(len(r), 1), 5) for c in counts]

    return {
        "bins": [round(float(c), 5) for c in centers],
        "stock": share(stock),
        "market": share(market),
    }


@dataclass
class Risk:
    vol_annual: float | None = None
    vol_market: float | None = None
    vol_ratio: float | None = None  # stock volatility / market volatility
    garch: GarchFit | None = None
    beta: float | None = None
    max_drawdown: float | None = None
    var_1m_dollars: float | None = None  # per $1,000
    level: str | None = None  # Calm | Normal | Bumpy | Very bumpy
    score: float | None = None  # higher = calmer


def bumpiness_level(vol_annual: float | None, cfg: dict[str, float]) -> str | None:
    if vol_annual is None:
        return None
    if vol_annual < cfg["calm_below"]:
        return "Calm"
    if vol_annual < cfg["normal_below"]:
        return "Normal"
    if vol_annual < cfg["bumpy_below"]:
        return "Bumpy"
    return "Very bumpy"


def score_bumpiness(vol_annual: float | None, worst_drawdown: float | None) -> float | None:
    """0-100, where a calmer stock scores higher."""
    return weighted_mean(
        [
            (interp_score(vol_annual, [0.10, 0.18, 0.30, 0.50, 0.80], [96, 82, 58, 30, 6]), 0.7),
            (interp_score(worst_drawdown, [-0.75, -0.50, -0.30, -0.15], [8, 30, 60, 92]), 0.3),
        ]
    )


def analyze_risk(adj: pd.Series, market_adj: pd.Series, cfg: dict[str, float]) -> Risk:
    out = Risk()
    r, m = log_returns(adj), log_returns(market_adj)
    out.vol_annual = annualized_volatility(r.tail(TRADING_DAYS))
    out.vol_market = annualized_volatility(m.tail(TRADING_DAYS))
    if out.vol_annual and out.vol_market:
        out.vol_ratio = out.vol_annual / out.vol_market
    out.beta = beta(r.tail(2 * TRADING_DAYS), m.tail(2 * TRADING_DAYS))
    dd = max_drawdown(adj.tail(5 * TRADING_DAYS))
    out.max_drawdown = dd.depth if dd else None
    out.garch = fit_garch(r, asymmetric=True, shock_cap=cfg.get("shock_cap"))
    if out.garch is not None:
        out.var_1m_dollars = value_at_risk(horizon_sigma(out.garch, 21))
    elif out.vol_annual is not None:
        out.var_1m_dollars = value_at_risk(out.vol_annual * math.sqrt(21 / TRADING_DAYS))
    out.level = bumpiness_level(out.vol_annual, cfg)
    out.score = score_bumpiness(out.vol_annual, out.max_drawdown)
    return out
