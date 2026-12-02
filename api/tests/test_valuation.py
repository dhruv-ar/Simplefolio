"""Valuation math checked against values worked out by hand."""

from datetime import date

import numpy as np
import pandas as pd
import pytest

from app.analytics import valuation as va
from app.config import get_scoring
from app.providers.base import Fundamentals, Period

CFG = get_scoring()["valuation"]


def test_capm_and_blume_and_wacc():
    assert va.cost_of_equity(0.04, 1.2, 0.055) == pytest.approx(0.106)
    assert va.blume_beta(1.5) == pytest.approx(1.335)
    # 80% equity at 10%, 20% debt at 5% with a 20% tax rate.
    assert va.wacc(800, 200, 0.10, 0.05, 0.20) == pytest.approx(0.088)
    assert va.wacc(0, 0, 0.10, 0.05, 0.20) == pytest.approx(0.10)


def test_growth_path_fades_in_a_straight_line():
    assert va.growth_path(0.10, 0.02, 2) == pytest.approx([0.10, 0.06])
    assert va.growth_path(0.25, 0.025, 5) == pytest.approx([0.25, 0.205, 0.16, 0.115, 0.07])


def test_dcf_hand_worked_example():
    # FCF 100, growth 10% then 6%, discount 10%, terminal growth 2%.
    # Year 1: 110 -> PV 100.  Year 2: 116.6 -> PV 96.3636.
    # Terminal: 116.6 * 1.02 / 0.08 = 1486.65 -> PV 1228.6364.
    # Business value 1425, minus 25 net debt = 1400, over 100 shares = $14.00.
    res = va.dcf(va.DcfInputs(100, 0.10, 0.02, 0.10, net_debt=25, shares=100, years=2))
    assert res.projected_fcf == pytest.approx([110, 116.6])
    assert res.present_values == pytest.approx([100, 96.363636])
    assert res.terminal_value == pytest.approx(1486.65)
    assert res.enterprise_value == pytest.approx(1425.0)
    assert res.fair_value == pytest.approx(14.00)


def test_dcf_net_cash_adds_value_and_bad_inputs_return_none():
    with_cash = va.dcf(va.DcfInputs(100, 0.10, 0.02, 0.10, net_debt=-75, shares=100, years=2))
    assert with_cash.fair_value == pytest.approx(15.00)
    assert va.dcf(va.DcfInputs(-5, 0.10, 0.02, 0.10, 0, 100, 2)) is None  # no cash flow
    assert va.dcf(va.DcfInputs(100, 0.10, 0.03, 0.03, 0, 100, 2)) is None  # rate <= growth
    assert va.dcf(va.DcfInputs(100, 0.10, 0.02, 0.10, 5000, 100, 2)) is None  # debt > value


def test_sensitivity_centre_matches_base_case_and_moves_the_right_way():
    inp = va.DcfInputs(100, 0.10, 0.02, 0.10, 25, 100, 2)
    grid = va.sensitivity(inp)
    values = grid["values"]
    assert values[2][2] == pytest.approx(14.00)
    assert values[4][2] > values[2][2] > values[0][2]  # more growth, more value
    assert values[2][0] > values[2][2] > values[2][4]  # higher discount rate, less value
    assert grid["growth"][2] == pytest.approx(0.10) and grid["discount_rate"][2] == pytest.approx(0.10)


def test_owner_cash_flow_averages_what_is_available():
    assert va.owner_cash_flow(100, 60) == pytest.approx(80)
    assert va.owner_cash_flow(100, None) == pytest.approx(100)
    assert va.owner_cash_flow(None, None) is None


def quarter(end, **kw):
    return Period(end=date.fromisoformat(end), **kw)


def test_trailing_sums_four_consecutive_quarters_else_latest_year():
    f = Fundamentals(
        annual=[quarter("2023-12-31", revenue=380.0)],
        quarterly=[quarter(d, revenue=100.0) for d in ("2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31")],
    )
    assert va.trailing(f, "revenue") == 400.0
    f.quarterly[1].revenue = None  # a gap: fall back to the fiscal year
    assert va.trailing(f, "revenue") == 380.0


def test_ttm_series_has_no_look_ahead():
    annual = [quarter("2022-12-31", eps_diluted=2.0), quarter("2023-12-31", eps_diluted=4.0)]
    idx = pd.bdate_range("2023-01-02", "2024-06-28")
    eps = va.ttm_series(annual, [], "eps_diluted", idx)
    # 2023 results (period end Dec 31) only become known 45 days later, on Feb 14 2024.
    assert np.isnan(eps.loc["2023-02-13"])
    assert eps.loc["2023-02-14"] == 2.0
    assert eps.loc["2024-02-13"] == 2.0
    assert eps.loc["2024-02-14"] == 4.0


def test_multiple_history_skips_losses_and_caps_extremes():
    idx = pd.bdate_range("2024-01-01", periods=4)
    close = pd.Series([100.0, 100.0, 100.0, 100.0], index=idx)
    eps = pd.Series([-1.0, 0.5, 5.0, 4.0], index=idx)
    out = va.multiple_history(close, eps, cap=75)
    assert list(out) == [75.0, 20.0, 25.0]  # the loss day is dropped, 200x is capped


def test_labels_and_scores_from_premium():
    labels = [va.label_from_premium(p, CFG) for p in (-0.30, 0.0, 0.30, 0.80)]
    assert labels == ["Cheap", "Fair", "Pricey", "Very pricey"]
    assert va.label_from_premium(None, CFG) is None
    assert va.score_from_premium(-0.5) > va.score_from_premium(0) > va.score_from_premium(1.0)


def make_fundamentals(fcf=100.0, net_income=100.0, debt=50.0, cash=150.0, **kw):
    years = [
        Period(
            end=date(2021 + i, 12, 31),
            revenue=1000.0 * 1.1**i,
            net_income=net_income,
            eps_diluted=5.0 + i,
            free_cash_flow=fcf,
            total_debt=debt,
            cash=cash,
            shares_diluted=20.0,
            interest_expense=2.5,
        )
        for i in range(4)
    ]
    return Fundamentals(
        annual=years, beta=1.0, trailing_pe=20.0, price_to_sales=3.0, total_debt=debt, total_cash=cash, **kw
    )


def flat_close(price=100.0):
    return pd.Series(price, index=pd.bdate_range("2020-01-01", "2025-06-30"))


def run(f, price=100.0, sector="Technology", peers=None):
    return va.analyze_valuation(price, flat_close(price), f, peers or [], 0.04, price * 20, 20.0, sector, CFG)


def test_analyze_valuation_matches_a_direct_dcf():
    f = make_fundamentals(analyst_revenue_growth=0.10)
    v = run(f)
    # Beta 1.0 stays 1.0 after Blume; cost of equity 4% + 5.5% = 9.5%.
    assert v.beta_used == pytest.approx(1.0) and v.cost_of_equity == pytest.approx(0.095)
    assert v.growth_source == "analyst_sales" and v.dcf_inputs.growth_start == pytest.approx(0.10)
    # Equity 2000, debt 50 at 5% (2.5 / 50), tax 21%.
    expected_rate = (2000 / 2050) * 0.095 + (50 / 2050) * 0.05 * 0.79
    assert v.dcf_inputs.discount_rate == pytest.approx(expected_rate)
    direct = va.dcf(va.DcfInputs(100.0, 0.10, 0.025, expected_rate, -100.0, 20.0, 10))
    assert v.dcf.fair_value == pytest.approx(direct.fair_value)
    assert v.dcf_premium == pytest.approx(100 / direct.fair_value - 1)
    assert v.fair_value_low < v.dcf.fair_value < v.fair_value_high


def test_growth_is_clipped_and_falls_back_to_history():
    assert run(make_fundamentals(analyst_revenue_growth=2.0)).dcf_inputs.growth_start == CFG["growth_cap"]
    v = run(make_fundamentals())
    assert v.growth_source == "history" and v.dcf_inputs.growth_start == pytest.approx(0.10, abs=1e-3)


@pytest.mark.parametrize(
    "kwargs,sector,reason",
    [
        ({"fcf": -10.0}, "Technology", "negative_fcf"),
        ({}, "Financial Services", "financial"),
        ({"fcf": 10.0, "net_income": -50.0}, "Technology", "no_value"),
        ({"debt": 5000.0, "cash": 0.0}, "Industrials", "debt_heavy"),
    ],
)
def test_dcf_is_skipped_with_a_reason(kwargs, sector, reason):
    v = run(make_fundamentals(**kwargs), sector=sector)
    assert v.dcf is None and v.dcf_skipped == reason
    assert v.label is not None  # relative valuation still gives an answer


def test_relative_premiums_vs_own_history_and_peers():
    f = make_fundamentals()
    peers = [
        va.PeerSnapshot("A", "A", trailing_pe=10.0, price_to_sales=2.0),
        va.PeerSnapshot("B", "B", trailing_pe=16.0, price_to_sales=2.0),
        va.PeerSnapshot("C", "C", trailing_pe=30.0, price_to_sales=2.0),
        va.PeerSnapshot("D", "D", trailing_pe=None, price_to_sales=None),
    ]
    v = run(f, peers=peers)
    pe = next(m for m in v.multiples if m.key == "pe")
    ps = next(m for m in v.multiples if m.key == "ps")
    assert pe.peer_median == 16.0 and pe.premium_peer == pytest.approx(0.25)  # 20 / 16 - 1
    assert ps.premium_peer == pytest.approx(0.5)
    # Profits exist, so price-to-sales is left out of the comparison.
    assert v.peer_premium == pytest.approx(0.25)
    assert pe.own_median == pytest.approx(float(v.pe_history.median()))
    assert v.own_premium == pytest.approx(pe.premium_own)
    assert v.relative_premium == pytest.approx((v.own_premium + v.peer_premium) / 2)


def test_price_to_sales_is_the_fallback_when_there_are_no_profits():
    f = make_fundamentals(fcf=-10.0, net_income=-20.0)
    f.trailing_pe = None
    for p in f.annual:
        p.eps_diluted = -1.0
    peers = [va.PeerSnapshot(t, t, price_to_sales=2.0) for t in "ABC"]
    v = run(f, peers=peers)
    assert v.dcf_skipped == "negative_fcf"
    assert v.peer_premium == pytest.approx(0.5)  # 3.0 / 2.0 - 1
    assert v.label is not None


def test_two_peers_are_not_enough_for_a_comparison():
    peers = [va.PeerSnapshot(t, t, trailing_pe=10.0) for t in "AB"]
    assert run(make_fundamentals(), peers=peers).peer_premium is None


def test_missing_everything_gives_no_label():
    v = va.analyze_valuation(10.0, flat_close(10.0), Fundamentals(), [], 0.04, None, None, None, CFG)
    assert v.dcf_skipped == "missing" and v.label is None and v.score is None
