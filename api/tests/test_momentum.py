"""Momentum indicators checked against textbook values."""

import numpy as np
import pandas as pd
import pytest

from app.analytics import momentum as mo

# Wilder's RSI worked example as published by StockCharts ("RSI" ChartSchool page).
STOCKCHARTS = [
    44.34,
    44.09,
    44.15,
    43.61,
    44.33,
    44.83,
    45.10,
    45.42,
    45.84,
    46.08,
    45.89,
    46.03,
    45.61,
    46.28,
    46.28,
    46.00,
    46.03,
    46.41,
    46.22,
    45.64,
    46.21,
]


def s(values):
    return pd.Series(values, index=pd.bdate_range("2024-01-01", periods=len(values)), dtype=float)


def test_sma():
    out = mo.sma(s([1, 2, 3, 4, 5]), 3)
    assert np.isnan(out.iloc[1]) and list(out.iloc[2:]) == [2.0, 3.0, 4.0]


def test_ema_seeded_with_first_value():
    out = mo.ema(s([1, 2, 3]), span=2)  # alpha = 2/3
    assert list(out.round(4)) == [1.0, 1.6667, 2.5556]


def test_rsi_matches_stockcharts_example():
    out = mo.rsi(s(STOCKCHARTS), 14)
    assert out.iloc[:14].isna().all()
    # First value: average gain 0.2386, average loss 0.1000 -> RS 2.386 -> RSI 70.46
    assert out.iloc[14] == pytest.approx(70.46, abs=0.05)
    assert out.iloc[15] == pytest.approx(66.25, abs=0.05)
    assert out.iloc[20] == pytest.approx(62.88, abs=0.1)


def test_rsi_extremes():
    assert mo.rsi(s(range(1, 40)), 14).iloc[-1] == 100.0
    assert mo.rsi(s(range(40, 1, -1)), 14).iloc[-1] == 0.0
    flat = mo.rsi(s([5.0] * 40), 14).iloc[-1]
    assert flat == 50.0
    assert mo.rsi(s([1, 2, 3]), 14).isna().all()


def test_macd_is_zero_for_a_flat_price_and_positive_in_an_uptrend():
    line, sig, hist = mo.macd(s([10.0] * 60))
    assert abs(line.iloc[-1]) < 1e-12 and abs(hist.iloc[-1]) < 1e-12
    line, _, _ = mo.macd(s(np.linspace(10, 30, 80)))
    assert line.iloc[-1] > 0


def test_crossovers_detects_trend_turning_up():
    prices = np.concatenate([np.linspace(200, 100, 300), np.linspace(100, 220, 300)])
    crosses = mo.crossovers(s(prices))
    assert [c.kind for c in crosses] == ["up"]
    assert crosses[0].date > s(prices).index[300]


def test_cluster_levels_merges_nearby():
    assert mo.cluster_levels([100, 101, 110]) == pytest.approx([100.5, 110.0])


def test_swing_lows_finds_the_dip():
    prices = [10] * 15 + [9, 8, 7, 8, 9] + [10] * 15
    assert mo.swing_lows(s(prices), wing=5) == [7.0]


def zone_series():
    # A dip to 80 six months ago, then a steady climb to 120.
    return s(np.concatenate([np.linspace(100, 80, 60), np.linspace(80, 120, 190)]))


def test_good_price_zone_without_fair_value_sits_below_price():
    z = mo.good_price_zone(zone_series(), None)
    assert z.high < 120 * 0.97 + 1e-9 and z.low < z.high and not z.in_zone
    assert z.basis == ["support"]


def test_good_price_zone_when_stock_is_below_fair_value_includes_today():
    z = mo.good_price_zone(zone_series(), fair_value=150)
    assert z.high == pytest.approx(120) and z.in_zone


def test_good_price_zone_spans_fair_value_and_support_and_respects_limits():
    close = zone_series()
    z = mo.good_price_zone(close, fair_value=100)
    assert z.high <= 120 * 0.97 + 1e-9
    assert z.low >= z.high * 0.85 - 1e-9  # at most 15% wide
    assert z.high - z.low >= z.high * 0.04 - 1e-9  # at least 4% wide
    assert "fair_value" in z.basis and not z.in_zone


def test_good_price_zone_needs_history():
    assert mo.good_price_zone(s([1, 2, 3]), None) is None


def test_analyze_momentum_uptrend_and_downtrend():
    up = mo.analyze_momentum(s(np.linspace(50, 150, 400)))
    down = mo.analyze_momentum(s(np.linspace(150, 50, 400)))
    assert up.above_sma200 and up.golden and up.trend == "up" and up.from_high == pytest.approx(0)
    assert not down.above_sma200 and not down.golden and down.trend == "down"
    assert down.from_high < -0.5
    assert down.score < 40
    # A straight-line rally pins RSI at 100: strong trend, but marked down for overheating.
    assert 55 < up.score < 80
