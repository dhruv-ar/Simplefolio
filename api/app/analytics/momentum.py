"""Momentum: "Is the trend helping or hurting?"

Moving averages and their crossovers, RSI, MACD, distance from the 52-week
high, and support levels (prices where buyers have stepped in before).
Functions take the split-adjusted closing price series, oldest first.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .util import interp_score, weighted_mean

TRADING_DAYS = 252


def sma(close: pd.Series, window: int) -> pd.Series:
    """Simple moving average: the mean of the last `window` closes."""
    return close.rolling(window, min_periods=window).mean()


def ema(close: pd.Series, span: int) -> pd.Series:
    """Exponential moving average seeded with the first value (standard MACD form)."""
    return close.ewm(span=span, adjust=False).mean()


def rsi(close: pd.Series, period: int = 14) -> pd.Series:
    """Wilder's Relative Strength Index, 0 to 100.

    The first average gain and loss are simple means of the first `period`
    changes; after that each is smoothed as (previous * (period-1) + current) / period.
    """
    delta = close.diff().to_numpy()[1:]
    out = np.full(len(close), np.nan)
    if len(delta) < period:
        return pd.Series(out, index=close.index)
    gains = np.where(delta > 0, delta, 0.0)
    losses = np.where(delta < 0, -delta, 0.0)
    avg_gain = gains[:period].mean()
    avg_loss = losses[:period].mean()

    def value(g: float, loss: float) -> float:
        if loss == 0:
            return 100.0 if g > 0 else 50.0
        return 100.0 - 100.0 / (1.0 + g / loss)

    out[period] = value(avg_gain, avg_loss)
    for i in range(period, len(delta)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        out[i + 1] = value(avg_gain, avg_loss)
    return pd.Series(out, index=close.index)


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> tuple[pd.Series, pd.Series, pd.Series]:
    """MACD line (fast EMA minus slow EMA), its signal line, and the histogram."""
    line = ema(close, fast) - ema(close, slow)
    sig = line.ewm(span=signal, adjust=False).mean()
    return line, sig, line - sig


@dataclass
class Crossover:
    date: pd.Timestamp
    kind: str  # "up" (50-day rose above 200-day) or "down"
    price: float


def crossovers(close: pd.Series, fast: int = 50, slow: int = 200) -> list[Crossover]:
    """Every day the fast average crossed the slow one."""
    f, s = sma(close, fast), sma(close, slow)
    diff = (f - s).dropna()
    if diff.empty:
        return []
    sign = np.sign(diff)
    sign = sign.replace(0, np.nan).ffill().dropna()
    change = sign.diff().fillna(0)
    out = []
    for day, step in change[change != 0].items():
        out.append(Crossover(day, "up" if step > 0 else "down", float(close.loc[day])))
    return out


def swing_lows(close: pd.Series, lookback: int = TRADING_DAYS, wing: int = 10) -> list[float]:
    """Local lows: closes that are the lowest within `wing` days on both sides."""
    recent = close.tail(lookback)
    values = recent.to_numpy()
    lows: list[float] = []
    for i in range(wing, len(values) - wing):
        window = values[i - wing : i + wing + 1]
        # A real dip: the lowest point nearby, with higher prices around it. On a
        # flat bottom only the first day counts.
        if values[i] == window.min() and window.max() > values[i] and values[i - 1] > values[i]:
            lows.append(float(values[i]))
    return lows


def cluster_levels(levels: list[float], tolerance: float = 0.03) -> list[float]:
    """Merge levels within `tolerance` of each other into their mean, sorted ascending."""
    clusters: list[list[float]] = []
    for level in sorted(levels):
        if clusters and level <= clusters[-1][0] * (1 + tolerance):
            clusters[-1].append(level)
        else:
            clusters.append([level])
    return [float(np.mean(c)) for c in clusters]


def support_levels(close: pd.Series) -> list[float]:
    """Support levels below today's price, nearest first.

    Built from clustered swing lows over the past year plus the 50-day and
    200-day averages when they sit below the price.
    """
    price = float(close.iloc[-1])
    levels = swing_lows(close)
    for window in (50, 200):
        avg = sma(close, window).iloc[-1]
        if pd.notna(avg):
            levels.append(float(avg))
    below = [lv for lv in cluster_levels(levels) if lv < price]
    return sorted(below, reverse=True)


@dataclass
class PriceZone:
    low: float
    high: float
    in_zone: bool  # today's price is already inside or below the zone
    basis: list[str] = field(default_factory=list)  # what the zone was built from


def good_price_zone(
    close: pd.Series,
    fair_value: float | None,
    min_gap: float = 0.03,
    max_width: float = 0.15,
    min_width: float = 0.04,
) -> PriceZone | None:
    """A price range that has historically been a better entry point.

    Rule (kept simple so it can be explained in one sentence):
    - Technical anchor: the nearest support level at least `min_gap` below today's price.
    - With no fair-value estimate, the zone runs from the next support down up to the anchor.
    - If the stock already trades at or below fair value, the zone runs from the
      anchor up to today's price: it is in the zone now.
    - Otherwise the zone spans from fair value to the anchor (whichever is lower
      to whichever is higher), capped just below today's price.
    The width is kept between `min_width` and `max_width` of the upper edge, and
    the zone never goes below 90% of the 52-week low.
    """
    if len(close) < 60:
        return None
    price = float(close.iloc[-1])
    year = close.tail(TRADING_DAYS)
    floor = float(year.min()) * 0.9
    supports = support_levels(close)
    anchors = [s for s in supports if s <= price * (1 - min_gap)]
    anchor = anchors[0] if anchors else max(float(year.min()), price * 0.85)
    basis = ["support"]

    if fair_value is None or fair_value <= 0:
        high = anchor
        lower = [s for s in supports if s < anchor * (1 - min_width)]
        low = lower[0] if lower else anchor * (1 - 0.08)
    elif fair_value >= price:
        basis.append("fair_value")
        high, low = price, anchor
    else:
        basis.append("fair_value")
        high = min(max(anchor, fair_value), price * (1 - min_gap))
        low = min(anchor, fair_value)

    low = max(low, floor, high * (1 - max_width))
    if high - low < high * min_width:
        low = high * (1 - min_width)
    return PriceZone(low=low, high=high, in_zone=price <= high * 1.005, basis=basis)


@dataclass
class Momentum:
    price: float
    sma50: float | None = None
    sma200: float | None = None
    above_sma50: bool | None = None
    above_sma200: bool | None = None
    golden: bool | None = None  # 50-day above 200-day
    last_cross: Crossover | None = None
    rsi: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    macd_hist: float | None = None
    high_52w: float | None = None
    low_52w: float | None = None
    from_high: float | None = None  # e.g. -0.12 = 12% below the 52-week high
    trend: str = "flat"  # up | flat | down
    score: float | None = None


def score_momentum(m: Momentum) -> float | None:
    """0-100. Rewards a rising trend, penalises overheated or broken ones."""
    trend_long = None if m.above_sma200 is None else (85.0 if m.above_sma200 else 20.0)
    trend_cross = None if m.golden is None else (80.0 if m.golden else 25.0)
    # RSI: healthiest in the 45-65 band; very high means overheated, very low means falling hard.
    rsi_score = interp_score(m.rsi, [15, 30, 45, 60, 70, 80, 90], [25, 40, 65, 85, 60, 35, 20])
    macd_score = None if m.macd_hist is None else (70.0 if m.macd_hist > 0 else 35.0)
    high_score = interp_score(m.from_high, [-0.50, -0.25, -0.10, 0.0], [10, 35, 65, 85])
    return weighted_mean(
        [
            (trend_long, 0.30),
            (trend_cross, 0.20),
            (rsi_score, 0.20),
            (macd_score, 0.15),
            (high_score, 0.15),
        ]
    )


def analyze_momentum(close: pd.Series) -> Momentum:
    price = float(close.iloc[-1])
    m = Momentum(price=price)
    s50, s200 = sma(close, 50), sma(close, 200)
    if pd.notna(s50.iloc[-1]):
        m.sma50 = float(s50.iloc[-1])
        m.above_sma50 = price > m.sma50
    if pd.notna(s200.iloc[-1]):
        m.sma200 = float(s200.iloc[-1])
        m.above_sma200 = price > m.sma200
    if m.sma50 is not None and m.sma200 is not None:
        m.golden = m.sma50 > m.sma200
    crosses = crossovers(close)
    m.last_cross = crosses[-1] if crosses else None
    r = rsi(close).iloc[-1]
    m.rsi = float(r) if pd.notna(r) else None
    if len(close) >= 35:
        line, sig, hist = macd(close)
        m.macd, m.macd_signal, m.macd_hist = float(line.iloc[-1]), float(sig.iloc[-1]), float(hist.iloc[-1])
    year = close.tail(TRADING_DAYS)
    m.high_52w, m.low_52w = float(year.max()), float(year.min())
    m.from_high = price / m.high_52w - 1.0

    # Trend word for the arrow: the slope of the 50-day average over the last month.
    if len(s50.dropna()) > 21:
        slope = float(s50.iloc[-1] / s50.iloc[-22] - 1.0)
        m.trend = "up" if slope > 0.02 else "down" if slope < -0.02 else "flat"
    m.score = score_momentum(m)
    return m
