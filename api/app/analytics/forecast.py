"""Forecast: "Where could it go?"

Two ways of simulating future prices:

- `gbm`: geometric Brownian motion whose daily volatility follows the GARCH
  forecast (high today, drifting back to normal).
- `bootstrap`: re-shuffled blocks of the stock's own past daily returns.

Both use the same modest drift. `backtest_methods` replays each method on
past dates, using only data available at the time, and the app shows whichever
gave the more honest ranges.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from scipy.stats import norm

from .risk import TRADING_DAYS, GarchFit, fit_garch, garch_variance_path, log_returns

PERCENTILES = (10, 25, 50, 75, 90)
HORIZON_DAYS = {"1m": 21, "3m": 63, "1y": 252}


def expected_drift(risk_free: float, beta: float | None, equity_risk_premium: float, floor: float, cap: float) -> float:
    """Yearly expected return from CAPM, kept inside a sober range.

    A stock's own past average return is far too noisy to project forward, so
    the simulation assumes the return investors would require for its risk.
    """
    b = 1.0 if beta is None else beta
    return float(min(max(risk_free + b * equity_risk_premium, floor), cap))


def simulate_gbm(
    start: float,
    daily_variance: np.ndarray,
    drift_annual: float,
    paths: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Price paths, shape (paths, days + 1), with a given variance for each future day.

    log return on day t = drift/252 - variance[t]/2 + sqrt(variance[t]) * Z.
    Antithetic pairs (Z and -Z) halve the simulation noise.
    """
    days = len(daily_variance)
    half = (paths + 1) // 2
    z = rng.standard_normal((half, days))
    z = np.vstack([z, -z])[:paths]
    steps = drift_annual / TRADING_DAYS - daily_variance / 2 + np.sqrt(daily_variance) * z
    log_paths = np.cumsum(steps, axis=1)
    out = np.empty((paths, days + 1))
    out[:, 0] = start
    out[:, 1:] = start * np.exp(log_paths)
    return out


def simulate_bootstrap(
    start: float,
    history: np.ndarray,
    days: int,
    drift_annual: float,
    paths: int,
    rng: np.random.Generator,
    block: int = 10,
) -> np.ndarray:
    """Price paths built from random blocks of past daily log returns.

    Blocks keep short bursts of calm and stormy days together. The history is
    re-centred so that its average matches the chosen drift.
    """
    hist = np.asarray(history, dtype=float)
    n = len(hist)
    block = max(1, min(block, n))
    centred = hist - hist.mean() + (drift_annual / TRADING_DAYS - hist.var() / 2)
    n_blocks = math.ceil(days / block)
    starts = rng.integers(0, n - block + 1, size=(paths, n_blocks))
    idx = (starts[:, :, None] + np.arange(block)[None, None, :]).reshape(paths, -1)[:, :days]
    log_paths = np.cumsum(centred[idx], axis=1)
    out = np.empty((paths, days + 1))
    out[:, 0] = start
    out[:, 1:] = start * np.exp(log_paths)
    return out


def simulate_fhs(
    start: float,
    fit: GarchFit,
    days: int,
    drift_annual: float,
    paths: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Filtered historical simulation: GARCH volatility with the stock's own real shocks.

    Each day's shock is drawn from the stock's past standardized shocks (so fat
    tails and lopsidedness are kept), scaled by that path's current volatility,
    and then fed back into the GARCH recursion so calm and stormy spells
    cluster inside every path the way they do in real markets.
    """
    z_hist = np.asarray(fit.std_resid, dtype=float)
    z_hist = z_hist[np.isfinite(z_hist)]
    z_hist = (z_hist - z_hist.mean()) / z_hist.std()  # exactly mean 0, variance 1
    # Keep the recursion stable even if the fitted persistence is at the edge.
    scale = min(1.0, 0.999 / max(fit.persistence, 1e-9))
    alpha, beta, gamma = fit.alpha * scale, fit.beta * scale, fit.gamma * scale
    omega = fit.long_run_variance * (1 - (alpha + beta + gamma / 2))
    h = np.full(paths, fit.next_variance)
    log_price = np.zeros(paths)
    out = np.empty((paths, days + 1))
    out[:, 0] = start
    daily_drift = drift_annual / TRADING_DAYS
    for t in range(days):
        z = rng.choice(z_hist, size=paths, replace=True)
        shock = np.sqrt(h) * z
        log_price += daily_drift - h / 2 + shock
        out[:, t + 1] = start * np.exp(log_price)
        h = omega + (alpha + gamma * (shock < 0)) * shock**2 + beta * h
    return out


def lognormal_quantile(start: float, drift_annual: float, total_variance: float, days: int, q: float) -> float:
    """Exact quantile of the GBM end price when daily variances are known in advance."""
    mean = drift_annual * days / TRADING_DAYS - total_variance / 2
    return float(start * math.exp(mean + math.sqrt(total_variance) * norm.ppf(q)))


@dataclass
class Forecast:
    method: str  # gbm | bootstrap | fhs
    horizon_days: int
    start: float
    drift_annual: float
    days: list[int] = field(default_factory=list)  # trading days ahead for each band point
    bands: dict[int, list[float]] = field(default_factory=dict)  # percentile -> prices
    end: dict[int, float] = field(default_factory=dict)  # percentile -> end price
    prob_above: float = 0.5
    sample_paths: list[list[float]] = field(default_factory=list)
    paths: int = 0


def summarize(sims: np.ndarray, method: str, drift: float, sample_paths: int, max_points: int = 64) -> Forecast:
    """Collapse simulated paths into percentile bands and headline numbers."""
    n_paths, n = sims.shape
    days = n - 1
    step_idx = np.unique(np.linspace(0, days, min(days + 1, max_points)).round().astype(int))
    pct = np.percentile(sims[:, step_idx], PERCENTILES, axis=0)
    start = float(sims[0, 0])
    picks = np.linspace(0, n_paths - 1, sample_paths).astype(int) if sample_paths else []
    return Forecast(
        method=method,
        horizon_days=days,
        start=start,
        drift_annual=drift,
        days=[int(d) for d in step_idx],
        bands={p: [float(v) for v in pct[i]] for i, p in enumerate(PERCENTILES)},
        end={p: float(pct[i][-1]) for i, p in enumerate(PERCENTILES)},
        prob_above=float((sims[:, -1] > start).mean()),
        sample_paths=[[float(v) for v in sims[i, step_idx]] for i in picks],
        paths=n_paths,
    )


def run_forecast(
    close: pd.Series,
    fit: GarchFit | None,
    horizon_days: int,
    drift_annual: float,
    method: str = "gbm",
    paths: int = 10_000,
    sample_paths: int = 20,
    block: int = 10,
    seed: int | None = 7,
) -> Forecast | None:
    """Simulate `paths` futures and summarise them. None if there is too little history."""
    returns = log_returns(close)
    if len(returns) < 120:
        return None
    start = float(close.iloc[-1])
    rng = np.random.default_rng(seed)
    if method == "bootstrap":
        sims = simulate_bootstrap(
            start, returns.tail(3 * TRADING_DAYS).to_numpy(), horizon_days, drift_annual, paths, rng, block
        )
    elif method == "fhs" and fit is not None and fit.std_resid is not None:
        sims = simulate_fhs(start, fit, horizon_days, drift_annual, paths, rng)
    else:
        method = "gbm"
        if fit is None:
            var = np.full(horizon_days, float(returns.tail(TRADING_DAYS).var()))
        else:
            var = garch_variance_path(fit.next_variance, fit.long_run_variance, fit.persistence, horizon_days)
        sims = simulate_gbm(start, var, drift_annual, paths, rng)
    return summarize(sims, method, drift_annual, sample_paths)


# ------------------------------------------------------------------- backtest
METHODS = ("gbm", "bootstrap", "fhs")
QUANTILES = np.array([0.10, 0.25, 0.50, 0.75, 0.90])


@dataclass
class MethodBacktest:
    method: str
    windows: int
    coverage_80: float  # share of past windows where the real price fell inside the 80% range
    coverage_50: float  # same for the 50% range
    pinball: float  # average quantile loss over the five published percentiles; lower is better
    hit_rate_up: float  # how often the real price ended above the start
    mean_prob_up: float  # the average "chance it is higher" the method gave


@dataclass
class ForecastBacktest:
    horizon_days: int
    results: list[MethodBacktest]
    best: str


def pinball_loss(quantile_values: np.ndarray, actual: float, levels: np.ndarray = QUANTILES) -> float:
    """Average quantile (pinball) loss, a proper scoring rule for percentile forecasts."""
    diff = actual - quantile_values
    return float(np.mean(np.maximum(levels * diff, (levels - 1) * diff)))


def terminal_log_quantiles(
    method: str,
    returns: pd.Series,
    fit: GarchFit,
    drift_annual: float,
    horizon_days: int,
    rng: np.random.Generator,
    paths: int = 2000,
    block: int = 10,
) -> tuple[np.ndarray, float]:
    """(log-return quantiles at QUANTILES, probability of ending higher) for one method."""
    if method == "gbm":
        total_var = float(
            garch_variance_path(fit.next_variance, fit.long_run_variance, fit.persistence, horizon_days).sum()
        )
        mean = drift_annual * horizon_days / TRADING_DAYS - total_var / 2
        sd = math.sqrt(total_var)
        return mean + sd * norm.ppf(QUANTILES), float(1 - norm.cdf(-mean / sd))
    if method == "bootstrap":
        sims = simulate_bootstrap(
            1.0, returns.tail(3 * TRADING_DAYS).to_numpy(), horizon_days, drift_annual, paths, rng, block
        )
    elif method == "fhs":
        sims = simulate_fhs(1.0, fit, horizon_days, drift_annual, paths, rng)
    else:
        raise ValueError(f"unknown method {method}")
    end = np.log(sims[:, -1])
    return np.quantile(end, QUANTILES), float((end > 0).mean())


def backtest_methods(
    close: pd.Series,
    drift_annual: float,
    horizon_days: int = 21,
    max_windows: int = 48,
    min_history: int = 504,
    methods: tuple[str, ...] = METHODS,
    asymmetric: bool = False,
    block: int = 10,
    seed: int = 11,
    shock_cap: float | None = None,
) -> ForecastBacktest | None:
    """Walk forward through history and score each method's percentile forecasts.

    At each past date only earlier prices are used to build the forecast, and
    the windows do not overlap, so there is no look-ahead. The best method is
    the one with the lowest pinball loss.
    """
    prices = close.dropna()
    n = len(prices)
    origins = list(range(n - 1 - horizon_days, min_history, -horizon_days))[:max_windows]
    if len(origins) < 12:
        return None
    rng = np.random.default_rng(seed)
    stats = {m: {"in80": 0, "in50": 0, "pinball": 0.0, "prob_up": 0.0} for m in methods}
    ups = 0
    windows = 0
    for o in origins:
        past = prices.iloc[: o + 1]
        actual = math.log(float(prices.iloc[o + horizon_days]) / float(past.iloc[-1]))
        rets = log_returns(past)
        fit = fit_garch(rets, max_obs=1008, asymmetric=asymmetric, shock_cap=shock_cap)
        if fit is None:
            continue
        windows += 1
        ups += int(actual > 0)
        for m in methods:
            q, prob_up = terminal_log_quantiles(m, rets, fit, drift_annual, horizon_days, rng, block=block)
            st = stats[m]
            st["in80"] += int(q[0] <= actual <= q[4])
            st["in50"] += int(q[1] <= actual <= q[3])
            st["pinball"] += pinball_loss(q, actual)
            st["prob_up"] += prob_up
    if windows < 12:
        return None
    results = [
        MethodBacktest(
            method=m,
            windows=windows,
            coverage_80=st["in80"] / windows,
            coverage_50=st["in50"] / windows,
            pinball=st["pinball"] / windows,
            hit_rate_up=ups / windows,
            mean_prob_up=st["prob_up"] / windows,
        )
        for m, st in stats.items()
    ]
    best = min(results, key=lambda r: r.pinball).method
    return ForecastBacktest(horizon_days, results, best)
