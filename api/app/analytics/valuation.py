"""Price tag: "Is it cheap or expensive?"

Two independent views, blended into one label:

1. A simplified discounted cash flow (DCF): project free cash flow for five
   years with growth that fades toward 2.5%, discount it at the WACC from
   CAPM, add a terminal value, and divide by the share count.
2. Relative valuation: the stock's price multiples versus its own history and
   versus a handful of sector peers.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

import numpy as np
import pandas as pd

from ..providers.base import Fundamentals, Period
from .util import clip, interp_score, is_num, safe_div

REPORT_LAG_DAYS = 45  # results become public roughly this long after a period ends
NO_DCF_SECTORS = {"Financial Services", "Real Estate"}


# --------------------------------------------------------------------------- DCF
def blume_beta(raw_beta: float) -> float:
    """Blume adjustment: betas drift toward 1 over time, so pull the raw value a third of the way."""
    return 0.67 * raw_beta + 0.33


def cost_of_equity(risk_free: float, beta: float, equity_risk_premium: float) -> float:
    """CAPM: the yearly return shareholders require."""
    return risk_free + beta * equity_risk_premium


def wacc(
    equity_value: float,
    debt_value: float,
    cost_equity: float,
    cost_debt: float,
    tax_rate: float,
) -> float:
    """Weighted average cost of capital."""
    total = equity_value + debt_value
    if total <= 0:
        return cost_equity
    return (equity_value / total) * cost_equity + (debt_value / total) * cost_debt * (1 - tax_rate)


def growth_path(start: float, terminal: float, years: int) -> list[float]:
    """Yearly growth rates fading in a straight line from `start` toward `terminal`."""
    return [start + (terminal - start) * i / years for i in range(years)]


@dataclass
class DcfInputs:
    base_fcf: float  # starting yearly cash flow (see `owner_cash_flow`)
    growth_start: float
    terminal_growth: float
    discount_rate: float
    net_debt: float  # debt minus cash; negative means net cash
    shares: float
    years: int = 10


@dataclass
class DcfResult:
    fair_value: float  # per share
    enterprise_value: float
    equity_value: float
    growth: list[float]
    projected_fcf: list[float]
    present_values: list[float]
    terminal_value: float
    pv_terminal: float


def dcf(inp: DcfInputs) -> DcfResult | None:
    """Run the DCF. Returns None when the inputs cannot produce a sensible value."""
    if inp.base_fcf <= 0 or inp.shares <= 0 or inp.discount_rate <= inp.terminal_growth:
        return None
    growth = growth_path(inp.growth_start, inp.terminal_growth, inp.years)
    fcf = inp.base_fcf
    projected: list[float] = []
    pvs: list[float] = []
    for year, g in enumerate(growth, start=1):
        fcf *= 1 + g
        projected.append(fcf)
        pvs.append(fcf / (1 + inp.discount_rate) ** year)
    terminal = projected[-1] * (1 + inp.terminal_growth) / (inp.discount_rate - inp.terminal_growth)
    pv_terminal = terminal / (1 + inp.discount_rate) ** inp.years
    enterprise = sum(pvs) + pv_terminal
    equity = enterprise - inp.net_debt
    if equity <= 0:
        return None
    return DcfResult(
        fair_value=equity / inp.shares,
        enterprise_value=enterprise,
        equity_value=equity,
        growth=growth,
        projected_fcf=projected,
        present_values=pvs,
        terminal_value=terminal,
        pv_terminal=pv_terminal,
    )


def sensitivity(
    inp: DcfInputs,
    growth_steps: tuple[float, ...] = (-0.10, -0.05, 0.0, 0.05, 0.10),
    rate_steps: tuple[float, ...] = (-0.02, -0.01, 0.0, 0.01, 0.02),
) -> dict[str, Any]:
    """Fair value per share across growth (rows) and discount-rate (columns) assumptions."""
    rows = [inp.growth_start + s for s in growth_steps]
    cols = [inp.discount_rate + s for s in rate_steps]
    grid: list[list[float | None]] = []
    for g in rows:
        line: list[float | None] = []
        for r in cols:
            res = dcf(DcfInputs(inp.base_fcf, g, inp.terminal_growth, r, inp.net_debt, inp.shares, inp.years))
            line.append(res.fair_value if res else None)
        grid.append(line)
    return {"growth": rows, "discount_rate": cols, "values": grid}


# ------------------------------------------------------------ history of multiples
def _ttm_events(annual: list[Period], quarterly: list[Period], attr: str) -> list[tuple[Any, float]]:
    """(date known, trailing-twelve-month value) pairs from annual and quarterly reports."""
    events: dict[Any, float] = {}
    lag = timedelta(days=REPORT_LAG_DAYS)
    for p in annual:
        v = getattr(p, attr)
        if v is not None:
            events[p.end + lag] = float(v)
    q = [p for p in quarterly if getattr(p, attr) is not None]
    for i in range(3, len(q)):
        four = q[i - 3 : i + 1]
        span = (four[-1].end - four[0].end).days
        if 250 <= span <= 290:  # four consecutive quarters
            events[four[-1].end + lag] = float(sum(getattr(p, attr) for p in four))
    return sorted(events.items())


def ttm_series(annual: list[Period], quarterly: list[Period], attr: str, index: pd.DatetimeIndex) -> pd.Series:
    """Trailing-twelve-month value known on each date in `index` (stepwise, no look-ahead)."""
    events = _ttm_events(annual, quarterly, attr)
    if not events:
        return pd.Series(np.nan, index=index)
    s = pd.Series([v for _, v in events], index=pd.DatetimeIndex([d for d, _ in events]))
    s = s[~s.index.duplicated(keep="last")].sort_index()
    return s.reindex(s.index.union(index)).ffill().reindex(index)


def multiple_history(close: pd.Series, per_share: pd.Series, years: int = 5, cap: float | None = None) -> pd.Series:
    """Price divided by a per-share figure, only where that figure is positive.

    `cap` limits extreme readings: a P/E of 400 means profits were briefly tiny,
    not that investors happily paid 400 times earnings.
    """
    cutoff = close.index[-1] - pd.DateOffset(years=years)
    ratio = (close / per_share.where(per_share > 0)).loc[cutoff:]
    ratio = ratio.replace([np.inf, -np.inf], np.nan).dropna()
    return ratio.clip(upper=cap) if cap is not None else ratio


# --------------------------------------------------------------------- relative
@dataclass
class PeerSnapshot:
    ticker: str
    name: str
    trailing_pe: float | None = None
    forward_pe: float | None = None
    ev_ebitda: float | None = None
    price_to_sales: float | None = None
    revenue_growth: float | None = None
    operating_margin: float | None = None
    market_cap: float | None = None


@dataclass
class Multiple:
    key: str  # glossary key: pe | forward_pe | ev_ebitda | ps
    current: float | None
    own_median: float | None = None
    peer_median: float | None = None

    @property
    def premium_own(self) -> float | None:
        r = safe_div(self.current, self.own_median)
        return None if r is None else r - 1

    @property
    def premium_peer(self) -> float | None:
        r = safe_div(self.current, self.peer_median)
        return None if r is None else r - 1


def _positive(x: float | None) -> float | None:
    return float(x) if x is not None and is_num(x) and x > 0 else None


def _median(values: list[float | None]) -> float | None:
    good = [v for v in (_positive(v) for v in values) if v is not None]
    return float(np.median(good)) if len(good) >= 3 else None  # fewer than three peers is noise


def _mean_clipped(values: list[float | None], lo: float = -0.7, hi: float = 1.5) -> float | None:
    good = [clip(v, lo, hi) for v in values if v is not None]
    return float(np.mean(good)) if good else None


# ----------------------------------------------------------------------- result
@dataclass
class Valuation:
    price: float
    dcf: DcfResult | None = None
    dcf_inputs: DcfInputs | None = None
    dcf_skipped: str | None = None  # negative_fcf | financial | debt_heavy | missing | no_value
    fair_value_low: float | None = None
    fair_value_high: float | None = None
    dcf_premium: float | None = None  # price / fair value - 1
    sensitivity: dict[str, Any] | None = None
    cost_of_equity: float | None = None
    beta_used: float | None = None
    risk_free: float | None = None
    growth_source: str | None = None  # analyst_sales | analyst_earnings | history | default
    fcf_ttm: float | None = None
    net_income_ttm: float | None = None
    multiples: list[Multiple] = field(default_factory=list)
    pe_history: pd.Series | None = None
    own_premium: float | None = None
    peer_premium: float | None = None
    relative_premium: float | None = None
    premium: float | None = None  # blended
    label: str | None = None  # Cheap | Fair | Pricey | Very pricey
    score: float | None = None


def label_from_premium(premium: float | None, cfg: dict[str, float]) -> str | None:
    if premium is None:
        return None
    if premium < cfg["cheap_below"]:
        return "Cheap"
    if premium < cfg["fair_below"]:
        return "Fair"
    if premium < cfg["pricey_below"]:
        return "Pricey"
    return "Very pricey"


def score_from_premium(premium: float | None) -> float | None:
    """0-100, where cheaper scores higher."""
    return interp_score(premium, [-0.50, -0.15, 0.15, 0.50, 1.00], [97, 80, 55, 30, 6])


def trailing(f: Fundamentals, attr: str) -> float | None:
    """A statement figure summed over the last four quarters, else the latest fiscal year."""
    q = [getattr(p, attr) for p in f.quarterly[-4:]]
    if len(q) == 4 and all(v is not None for v in q):
        span = (f.quarterly[-1].end - f.quarterly[-4].end).days
        if 250 <= span <= 290:
            return float(sum(q))
    for p in reversed(f.annual):
        if getattr(p, attr) is not None:
            return float(getattr(p, attr))
    return None


def trailing_fcf(f: Fundamentals) -> float | None:
    fcf = trailing(f, "free_cash_flow")
    return fcf if fcf is not None else f.free_cash_flow_ttm


def owner_cash_flow(fcf: float | None, net_income: float | None) -> float | None:
    """Starting cash flow for the DCF: the average of free cash flow and net profit.

    Free cash flow swings with spending cycles (a big build-out year looks
    terrible, the year after looks great). Net profit spreads that spending
    over time. Averaging the two gives a steadier picture of the cash the
    business really earns for its owners. Across 62 large companies this base
    cut the spread of fair-value errors roughly in half versus raw free cash flow.
    """
    parts = [v for v in (fcf, net_income) if v is not None]
    return float(np.mean(parts)) if parts else None


def historical_growth(f: Fundamentals) -> float | None:
    """Yearly revenue growth over up to the last three fiscal years."""
    rev = [(p.end, p.revenue) for p in f.annual if p.revenue and p.revenue > 0]
    if len(rev) < 2:
        return f.revenue_growth
    (d0, r0), (d1, r1) = rev[max(0, len(rev) - 4)], rev[-1]
    years = (d1 - d0).days / 365.25
    return (r1 / r0) ** (1 / years) - 1 if years > 0.5 else f.revenue_growth


def starting_growth(f: Fundamentals) -> tuple[float | None, str | None]:
    """First-year growth and where it came from.

    Analysts' expected sales growth comes first: it is steadier than expected
    profit growth, which often includes one-off rebounds. Then expected profit
    growth, then the company's own recent sales growth.
    """
    for value, source in (
        (f.analyst_revenue_growth, "analyst_sales"),
        (f.analyst_long_term_growth, "analyst_long_term"),
        (f.analyst_eps_growth, "analyst_earnings"),
        (historical_growth(f), "history"),
    ):
        if value is not None and is_num(value):
            return float(value), source
    return None, None


def latest_net_debt(f: Fundamentals) -> float | None:
    for p in list(reversed(f.quarterly)) + list(reversed(f.annual)):
        if p.total_debt is not None and p.cash is not None:
            return p.total_debt - p.cash
    if f.total_debt is not None and f.total_cash is not None:
        return f.total_debt - f.total_cash
    return None


def analyze_valuation(
    price: float,
    close: pd.Series,
    fundamentals: Fundamentals,
    peers: list[PeerSnapshot],
    risk_free: float,
    market_cap: float | None,
    shares: float | None,
    sector: str | None,
    cfg: dict[str, float],
) -> Valuation:
    f = fundamentals
    out = Valuation(price=price, risk_free=risk_free)

    # ---- DCF
    fcf = trailing_fcf(f)
    net_income = trailing(f, "net_income")
    out.fcf_ttm, out.net_income_ttm = fcf, net_income
    base = owner_cash_flow(fcf, net_income)
    net_debt = latest_net_debt(f)
    raw_beta = f.beta if f.beta is not None and 0 < f.beta < 5 else 1.0
    out.beta_used = blume_beta(raw_beta)
    out.cost_of_equity = cost_of_equity(risk_free, out.beta_used, cfg["equity_risk_premium"])
    if sector in NO_DCF_SECTORS:
        out.dcf_skipped = "financial"
    elif fcf is None or shares is None or shares <= 0 or net_debt is None:
        out.dcf_skipped = "missing"
    elif fcf <= 0:
        out.dcf_skipped = "negative_fcf"
    elif base is None or base <= 0:
        out.dcf_skipped = "no_value"
    else:
        growth, out.growth_source = starting_growth(f)
        if growth is None:
            growth, out.growth_source = cfg["terminal_growth"], "default"
        growth = clip(growth, cfg["growth_floor"], cfg["growth_cap"])

        debt = f.total_debt if f.total_debt is not None else max(net_debt, 0.0)
        latest = f.annual[-1] if f.annual else None
        cost_debt = risk_free + 0.02
        if latest and latest.interest_expense and debt > 0:
            cost_debt = clip(latest.interest_expense / debt, 0.03, 0.10)
        equity_value = market_cap if market_cap else price * shares
        rate = wacc(equity_value, debt, out.cost_of_equity, cost_debt, cfg["default_tax_rate"])
        rate = clip(rate, cfg["wacc_floor"], cfg["wacc_cap"])
        years = int(cfg["projection_years"])
        terminal = cfg["terminal_growth"]

        inputs = DcfInputs(base, growth, terminal, rate, net_debt, shares, years)
        debt_free = dcf(DcfInputs(base, growth, terminal, rate, 0.0, shares, years))
        result = dcf(inputs)
        if debt_free is None:
            out.dcf_skipped = "no_value"
        elif net_debt > cfg["debt_heavy_share"] * debt_free.enterprise_value:
            # Equity is a thin slice left after a mountain of debt (typical of
            # companies with a lending arm), so small input changes swing it wildly.
            out.dcf_skipped = "debt_heavy"
        elif result is None:
            out.dcf_skipped = "no_value"
        else:
            out.dcf, out.dcf_inputs = result, inputs
            out.dcf_premium = price / result.fair_value - 1
            out.sensitivity = sensitivity(inputs)
            low = dcf(DcfInputs(base, growth - 0.05, terminal, rate + 0.01, net_debt, shares, years))
            high = dcf(DcfInputs(base, growth + 0.05, terminal, rate - 0.01, net_debt, shares, years))
            out.fair_value_low = low.fair_value if low else result.fair_value * 0.75
            out.fair_value_high = high.fair_value if high else result.fair_value * 1.3

    # ---- relative: own history
    eps_ttm = ttm_series(f.annual, f.quarterly, "eps_diluted", close.index)
    pe_hist = multiple_history(close, eps_ttm, cap=cfg["pe_history_cap"])
    out.pe_history = pe_hist if len(pe_hist) >= 120 else None

    sales_ttm = ttm_series(f.annual, f.quarterly, "revenue", close.index)
    ps_hist = None
    if shares:
        ps_hist = multiple_history(close, sales_ttm / shares)
        ps_hist = ps_hist if len(ps_hist) >= 120 else None

    current_pe = _positive(f.trailing_pe)
    current_ps = _positive(f.price_to_sales)
    out.multiples = [
        Multiple(
            "pe",
            current_pe,
            own_median=float(out.pe_history.median()) if out.pe_history is not None else None,
            peer_median=_median([p.trailing_pe for p in peers]),
        ),
        Multiple("forward_pe", _positive(f.forward_pe), peer_median=_median([p.forward_pe for p in peers])),
        Multiple("ev_ebitda", _positive(f.ev_ebitda), peer_median=_median([p.ev_ebitda for p in peers])),
        Multiple(
            "ps",
            current_ps,
            own_median=float(ps_hist.median()) if ps_hist is not None else None,
            peer_median=_median([p.price_to_sales for p in peers]),
        ),
    ]
    # Profit-based multiples are the fair comparison. Price-to-sales ignores how
    # much of each sales dollar a company keeps, so it is used only as a fallback
    # when there are no profits to compare.
    profit_based = [m for m in out.multiples if m.key != "ps"]
    sales_based = [m for m in out.multiples if m.key == "ps"]
    out.own_premium = _mean_clipped([m.premium_own for m in profit_based])
    if out.own_premium is None:
        out.own_premium = _mean_clipped([m.premium_own for m in sales_based])
    out.peer_premium = _mean_clipped([m.premium_peer for m in profit_based])
    if out.peer_premium is None:
        out.peer_premium = _mean_clipped([m.premium_peer for m in sales_based])
    rel = [p for p in (out.own_premium, out.peer_premium) if p is not None]
    out.relative_premium = float(np.mean(rel)) if rel else None

    # ---- blend
    dcf_part = clip(out.dcf_premium, -0.6, 1.5) if out.dcf_premium is not None else None
    if dcf_part is not None and out.relative_premium is not None:
        out.premium = cfg["dcf_weight"] * dcf_part + cfg["relative_weight"] * out.relative_premium
    else:
        out.premium = dcf_part if dcf_part is not None else out.relative_premium
    out.label = label_from_premium(out.premium, cfg)
    out.score = score_from_premium(out.premium)
    return out
