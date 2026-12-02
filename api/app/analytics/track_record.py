"""Track record: "How has it been doing?"

Returns over standard windows, yearly growth rate (CAGR), comparison with the
S&P 500, how often months were positive, and drawdowns (falls from a peak).
All functions take a price series indexed by date, oldest first. Use the
dividend-adjusted series so returns include dividends.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .util import interp_score, weighted_mean

PERIOD_MONTHS: dict[str, int] = {"1M": 1, "6M": 6, "1Y": 12, "3Y": 36, "5Y": 60}
_START_TOLERANCE_DAYS = 10


def _start_value(series: pd.Series, months: int) -> float | None:
    """Price on the last trading day on or before `months` ago, if history reaches that far."""
    if series.empty:
        return None
    target = series.index[-1] - pd.DateOffset(months=months)
    if series.index[0] > target + pd.Timedelta(days=_START_TOLERANCE_DAYS):
        return None
    window = series.loc[:target]
    return float(window.iloc[-1]) if not window.empty else float(series.iloc[0])


def period_return(series: pd.Series, months: int) -> float | None:
    """Total return over the last `months` months, as a fraction."""
    start = _start_value(series, months)
    if start is None or start <= 0:
        return None
    return float(series.iloc[-1]) / start - 1.0


def cagr(series: pd.Series, months: int) -> float | None:
    """Compound annual growth rate over the last `months` months."""
    total = period_return(series, months)
    if total is None or total <= -1:
        return None
    return (1.0 + total) ** (12.0 / months) - 1.0


def monthly_returns(series: pd.Series) -> pd.Series:
    """Return for each calendar month, indexed by month end."""
    month_end = series.resample("ME").last().dropna()
    return month_end.pct_change().dropna()


def pct_positive_months(series: pd.Series, months: int = 36) -> float | None:
    rets = monthly_returns(series).tail(months)
    if len(rets) < 6:
        return None
    return float((rets > 0).mean())


def drawdown_series(series: pd.Series) -> pd.Series:
    """How far below its previous peak the price is on each day (0 to -1)."""
    return series / series.cummax() - 1.0


@dataclass
class Drawdown:
    depth: float  # e.g. -0.56 for a 56% fall
    peak: pd.Timestamp
    trough: pd.Timestamp
    recovered: pd.Timestamp | None  # first day back at the old peak
    months_to_recover: float | None  # from trough to recovery


def max_drawdown(series: pd.Series) -> Drawdown | None:
    """The single worst peak-to-trough fall and how long the recovery took."""
    if len(series) < 2:
        return None
    dd = drawdown_series(series)
    trough = dd.idxmin()
    depth = float(dd.loc[trough])
    if depth >= 0:
        return None
    peak = series.loc[:trough].idxmax()
    peak_value = float(series.loc[peak])
    after = series.loc[trough:]
    back = after[after >= peak_value]
    recovered = back.index[0] if not back.empty else None
    months = (recovered - trough).days / 30.44 if recovered is not None else None
    return Drawdown(depth, peak, trough, recovered, months)


def growth_of(series: pd.Series, months: int, amount: float = 1000.0) -> pd.Series:
    """What `amount` invested `months` ago would be worth on each day since."""
    target = series.index[-1] - pd.DateOffset(months=months)
    window = series.loc[series.index >= target]
    if window.empty:
        return window
    return window / float(window.iloc[0]) * amount


@dataclass
class TrackRecord:
    returns: dict[str, float | None] = field(default_factory=dict)
    benchmark_returns: dict[str, float | None] = field(default_factory=dict)
    cagr_5y: float | None = None
    cagr_3y: float | None = None
    benchmark_cagr_5y: float | None = None
    positive_months: float | None = None
    months_up_last_12: int | None = None
    months_counted: int | None = None
    worst_drawdown: Drawdown | None = None
    score: float | None = None


def score_track_record(
    excess_1y: float | None, excess_cagr: float | None, positive_months: float | None
) -> float | None:
    """0-100. Beating the market over one and five years, and doing it steadily."""
    return weighted_mean(
        [
            (interp_score(excess_1y, [-0.40, -0.10, 0.0, 0.10, 0.40], [5, 35, 55, 70, 97]), 0.45),
            (interp_score(excess_cagr, [-0.20, -0.05, 0.0, 0.05, 0.20], [5, 35, 55, 70, 97]), 0.35),
            (interp_score(positive_months, [0.35, 0.50, 0.60, 0.72], [10, 40, 65, 95]), 0.20),
        ]
    )


def analyze_track_record(adj: pd.Series, benchmark_adj: pd.Series) -> TrackRecord:
    out = TrackRecord()
    for label, months in PERIOD_MONTHS.items():
        out.returns[label] = period_return(adj, months)
        out.benchmark_returns[label] = period_return(benchmark_adj, months)
    out.cagr_5y = cagr(adj, 60)
    out.cagr_3y = cagr(adj, 36)
    out.benchmark_cagr_5y = cagr(benchmark_adj, 60)
    out.positive_months = pct_positive_months(adj)
    last12 = monthly_returns(adj).tail(12)
    if len(last12) >= 6:
        out.months_up_last_12 = int((last12 > 0).sum())
        out.months_counted = int(len(last12))
    out.worst_drawdown = max_drawdown(adj.tail(252 * 5))

    r1, b1 = out.returns["1Y"], out.benchmark_returns["1Y"]
    excess_1y = r1 - b1 if r1 is not None and b1 is not None else None
    # Use the longest window both series cover: five years, else three.
    long_stock, long_bench = out.cagr_5y, out.benchmark_cagr_5y
    if long_stock is None:
        long_stock, long_bench = out.cagr_3y, cagr(benchmark_adj, 36)
    excess_long = long_stock - long_bench if long_stock is not None and long_bench is not None else None
    out.score = score_track_record(excess_1y, excess_long, out.positive_months)
    return out


def lump_sum_value(series: pd.Series, months: int, amount: float) -> pd.Series:
    """Value over time of `amount` invested all at once `months` ago."""
    return growth_of(series, months, amount)


def dca_value(series: pd.Series, months: int, amount: float) -> pd.Series:
    """Value over time of `amount` split into equal monthly purchases.

    The first purchase is made on the first day of the window and one more on
    the first trading day of each following month, `months` purchases in all.
    Money not yet invested is held as cash and counts toward the value, so the
    line starts at `amount` just like the all-at-once line.
    """
    target = series.index[-1] - pd.DateOffset(months=months)
    window = series.loc[series.index >= target]
    if window.empty or months < 1:
        return window
    buy_days = [window.index[0]]
    month_starts = window.groupby([window.index.year, window.index.month]).head(1).index
    buy_days += [d for d in month_starts if d > window.index[0]]
    buy_days = buy_days[:months]
    installment = amount / len(buy_days)
    shares_bought = pd.Series(0.0, index=window.index)
    for day in buy_days:
        shares_bought.loc[day] += installment / float(window.loc[day])
    shares = shares_bought.cumsum()
    spent = pd.Series(0.0, index=window.index)
    spent.loc[buy_days] = installment
    cash = amount - spent.cumsum()
    return shares * window + cash


def to_points(series: pd.Series, max_points: int = 260, digits: int = 2) -> list[dict[str, object]]:
    """Convert a series to chart-ready `[{t, v}]`, thinning long series evenly."""
    s = series.dropna()
    if len(s) > max_points:
        idx = np.unique(np.linspace(0, len(s) - 1, max_points).round().astype(int))
        s = s.iloc[idx]
    return [{"t": ts.strftime("%Y-%m-%d"), "v": round(float(v), digits)} for ts, v in s.items()]
