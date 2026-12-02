"""Track-record math checked against values worked out by hand."""

import pandas as pd
import pytest

from app.analytics import track_record as tr


def series(pairs):
    return pd.Series([v for _, v in pairs], index=pd.to_datetime([d for d, _ in pairs]), dtype=float)


PRICES = series(
    [("2022-01-31", 100), ("2023-01-31", 100), ("2023-07-31", 110), ("2023-12-29", 130), ("2024-01-31", 121)]
)


def test_period_return_uses_last_trading_day_on_or_before_start():
    assert tr.period_return(PRICES, 12) == pytest.approx(0.21)  # 121 / 100
    assert tr.period_return(PRICES, 1) == pytest.approx(121 / 130 - 1)  # start = Dec 29


def test_period_return_is_none_when_history_is_too_short():
    assert tr.period_return(PRICES, 36) is None
    assert tr.period_return(PRICES.iloc[:0], 12) is None


def test_cagr_two_years():
    # 100 -> 121 over two years is exactly 10% a year.
    assert tr.cagr(PRICES, 24) == pytest.approx(0.10)


def test_monthly_returns_and_positive_share():
    s = series(
        [
            ("2024-01-31", 100),
            ("2024-02-29", 110),
            ("2024-03-28", 99),
            ("2024-04-30", 108.9),
            ("2024-05-31", 108.9),
            ("2024-06-28", 120),
            ("2024-07-31", 126),
        ]
    )
    rets = tr.monthly_returns(s)
    assert list(rets.round(4)) == [0.10, -0.10, 0.10, 0.0, pytest.approx(0.1019, abs=1e-4), 0.05]
    assert tr.pct_positive_months(s) == pytest.approx(4 / 6)


def test_max_drawdown_depth_dates_and_recovery():
    s = pd.Series([100, 120, 60, 90, 120, 130], index=pd.date_range("2024-01-01", periods=6, freq="MS"), dtype=float)
    dd = tr.max_drawdown(s)
    assert dd.depth == pytest.approx(-0.5)
    assert dd.peak == pd.Timestamp("2024-02-01")
    assert dd.trough == pd.Timestamp("2024-03-01")
    assert dd.recovered == pd.Timestamp("2024-05-01")
    assert dd.months_to_recover == pytest.approx(61 / 30.44)


def test_max_drawdown_not_recovered_and_never_fell():
    falling = pd.Series([100.0, 80.0, 90.0], index=pd.date_range("2024-01-01", periods=3))
    assert tr.max_drawdown(falling).recovered is None
    rising = pd.Series([1.0, 2.0, 3.0], index=pd.date_range("2024-01-01", periods=3))
    assert tr.max_drawdown(rising) is None


def test_lump_sum_and_dca_known_example():
    # $200, price $10 then $20. All at once: 20 shares -> $400.
    # Monthly: $100 buys 10 shares at $10, $100 buys 5 shares at $20 -> 15 shares -> $300.
    s = series([("2024-01-02", 10), ("2024-02-01", 20), ("2024-03-01", 20)])
    lump = tr.lump_sum_value(s, 2, 200)
    dca = tr.dca_value(s, 2, 200)
    assert lump.iloc[-1] == pytest.approx(400)
    assert dca.iloc[-1] == pytest.approx(300)
    assert dca.iloc[0] == pytest.approx(200)  # 10 shares * $10 + $100 still in cash


def test_dca_on_flat_price_never_changes_value():
    s = pd.Series(50.0, index=pd.bdate_range("2023-01-02", "2024-01-02"))
    assert tr.dca_value(s, 12, 1000).round(6).eq(1000).all()


def test_score_rewards_beating_the_market():
    strong = tr.score_track_record(0.40, 0.20, 0.72)
    weak = tr.score_track_record(-0.40, -0.20, 0.35)
    middle = tr.score_track_record(0.0, 0.0, 0.55)
    assert strong > 90 and weak < 15 and 45 < middle < 60
    assert tr.score_track_record(None, None, None) is None


def test_to_points_thins_and_formats():
    s = pd.Series(range(1000), index=pd.date_range("2020-01-01", periods=1000), dtype=float)
    pts = tr.to_points(s, max_points=50)
    assert len(pts) == 50 and pts[0] == {"t": "2020-01-01", "v": 0.0} and pts[-1]["v"] == 999.0
