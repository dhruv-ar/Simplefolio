"""Business-health math checked by hand."""

from datetime import date

import pytest

from app.analytics import health as he
from app.providers.base import Fundamentals, Period


def test_growth_helpers():
    assert he.growth(120, 100) == pytest.approx(0.20)
    assert he.growth(120, 0) is None and he.growth(120, -5) is None and he.growth(None, 100) is None
    assert he.annual_growth_rate(133.1, 100, 3) == pytest.approx(0.10)
    assert he.annual_growth_rate(-1, 100, 3) is None


GOOD = Period(
    end=date(2024, 12, 31),
    revenue=1200,
    gross_profit=600,
    operating_income=300,
    net_income=240,
    eps_diluted=2.4,
    operating_cash_flow=320,
    free_cash_flow=250,
    total_debt=100,
    cash=400,
    equity=1000,
    total_assets=2000,
    current_assets=800,
    current_liabilities=400,
    shares_diluted=100,
    interest_expense=10,
)
PRIOR = Period(
    end=date(2023, 12, 31),
    revenue=1000,
    gross_profit=480,
    operating_income=220,
    net_income=180,
    eps_diluted=1.8,
    operating_cash_flow=250,
    free_cash_flow=200,
    total_debt=150,
    cash=300,
    equity=900,
    total_assets=1900,
    current_assets=700,
    current_liabilities=400,
    shares_diluted=100,
    interest_expense=12,
)


def test_piotroski_perfect_and_zero():
    assert he.piotroski(GOOD, PRIOR) == (9, 9)
    # Swapping the years turns every "improved" test into a failure. What still
    # passes: profit > 0, cash flow > 0, cash flow > profit, and no new shares issued.
    assert he.piotroski(PRIOR, GOOD) == (4, 9)
    assert he.piotroski(Period(end=date(2024, 12, 31)), Period(end=date(2023, 12, 31))) == (0, 0)


def test_analyze_health_numbers():
    h = he.analyze_health(Fundamentals(annual=[PRIOR, GOOD]))
    assert h.revenue_growth == pytest.approx(0.20)
    assert h.eps_growth == pytest.approx(1 / 3)
    assert h.gross_margin == pytest.approx(0.50)
    assert h.operating_margin == pytest.approx(0.25)
    assert h.operating_margin_change == pytest.approx(0.03)
    assert h.net_cash == pytest.approx(300) and h.debt_to_equity == pytest.approx(0.10)
    assert h.interest_coverage == pytest.approx(30)
    assert h.fcf_margin == pytest.approx(250 / 1200) and h.fcf_growth == pytest.approx(0.25)
    assert h.piotroski == 9
    assert {he.dot_color(v) for v in h.scores.values()} == {"green"}
    assert h.score > 80


def test_weak_company_scores_low():
    bad = Period(
        end=date(2024, 12, 31),
        revenue=800,
        gross_profit=100,
        operating_income=-80,
        net_income=-120,
        eps_diluted=-1.2,
        operating_cash_flow=-60,
        free_cash_flow=-100,
        total_debt=900,
        cash=50,
        equity=200,
        total_assets=1500,
        interest_expense=70,
    )
    h = he.analyze_health(Fundamentals(annual=[PRIOR, bad]))
    assert h.revenue_growth == pytest.approx(-0.20)
    assert h.net_cash == pytest.approx(-850) and h.debt_to_equity == pytest.approx(4.5)
    assert h.score < 25
    assert he.dot_color(h.scores["debt"]) == "red" and he.dot_color(h.scores["cash_flow"]) == "red"


def test_no_data_gives_no_score():
    h = he.analyze_health(Fundamentals())
    assert h.score is None and all(v is None for v in h.scores.values())
    assert he.dot_color(None) is None
