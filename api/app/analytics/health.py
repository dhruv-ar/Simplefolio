"""Business health: "Is the company itself strong?"

Growth in sales and profit, profit margins, debt versus cash, interest
coverage and free cash flow, plus the Piotroski F-score as a cross-check.
Everything is computed from reported fiscal-year numbers.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from ..providers.base import Fundamentals, Period
from .util import interp_score, safe_div, weighted_mean


def growth(new: float | None, old: float | None) -> float | None:
    """Fractional change from `old` to `new`; None when the base is not positive."""
    if new is None or old is None or old <= 0:
        return None
    return new / old - 1.0


def annual_growth_rate(new: float | None, old: float | None, years: float) -> float | None:
    """Compound yearly growth between two positive values `years` apart."""
    if new is None or old is None or old <= 0 or new <= 0 or years <= 0:
        return None
    return (new / old) ** (1.0 / years) - 1.0


def piotroski(current: Period, previous: Period) -> tuple[int, int]:
    """Piotroski F-score: (points earned, tests that could be evaluated) out of 9."""

    def roa(p: Period) -> float | None:
        return safe_div(p.net_income, p.total_assets)

    def gt(a: float | None, b: float | None) -> bool | None:
        return None if a is None or b is None else a > b

    tests: list[bool | None] = [
        gt(roa(current), 0.0),
        gt(current.operating_cash_flow, 0.0),
        gt(roa(current), roa(previous)),
        gt(current.operating_cash_flow, current.net_income),
        gt(
            safe_div(previous.total_debt, previous.total_assets),
            safe_div(current.total_debt, current.total_assets),
        ),
        gt(
            safe_div(current.current_assets, current.current_liabilities),
            safe_div(previous.current_assets, previous.current_liabilities),
        ),
        None
        if current.shares_diluted is None or previous.shares_diluted is None
        else current.shares_diluted <= previous.shares_diluted * 1.005,
        gt(
            safe_div(current.gross_profit, current.revenue),
            safe_div(previous.gross_profit, previous.revenue),
        ),
        gt(
            safe_div(current.revenue, current.total_assets),
            safe_div(previous.revenue, previous.total_assets),
        ),
    ]
    evaluated = [t for t in tests if t is not None]
    return sum(1 for t in evaluated if t), len(evaluated)


@dataclass
class Health:
    revenue_growth: float | None = None  # latest fiscal year vs the one before
    revenue_growth_3y: float | None = None  # yearly rate over three years
    eps_growth: float | None = None
    eps_growth_3y: float | None = None
    gross_margin: float | None = None
    operating_margin: float | None = None
    net_margin: float | None = None
    operating_margin_change: float | None = None  # in fraction points vs prior year
    debt_to_equity: float | None = None
    total_debt: float | None = None
    cash: float | None = None
    net_cash: float | None = None  # cash minus debt
    interest_coverage: float | None = None
    free_cash_flow: float | None = None
    fcf_margin: float | None = None
    fcf_growth: float | None = None
    piotroski: int | None = None
    piotroski_tests: int | None = None
    scores: dict[str, float | None] = field(default_factory=dict)  # growth/profit/debt/cash_flow
    score: float | None = None


def dot_color(score: float | None) -> str | None:
    if score is None:
        return None
    return "green" if score >= 65 else "amber" if score >= 40 else "red"


def analyze_health(f: Fundamentals) -> Health:
    h = Health()
    years = [p for p in f.annual if p.revenue is not None or p.net_income is not None]
    cur = years[-1] if years else None
    prev = years[-2] if len(years) >= 2 else None
    oldest = years[max(0, len(years) - 4)] if len(years) >= 3 else None

    if cur:
        h.gross_margin = safe_div(cur.gross_profit, cur.revenue)
        h.operating_margin = safe_div(cur.operating_income, cur.revenue)
        h.net_margin = safe_div(cur.net_income, cur.revenue)
        h.free_cash_flow = cur.free_cash_flow
        h.fcf_margin = safe_div(cur.free_cash_flow, cur.revenue)
        if cur.interest_expense and cur.interest_expense > 0 and cur.operating_income is not None:
            h.interest_coverage = cur.operating_income / cur.interest_expense
    if cur and prev:
        h.revenue_growth = growth(cur.revenue, prev.revenue)
        h.eps_growth = growth(cur.eps_diluted, prev.eps_diluted)
        h.fcf_growth = growth(cur.free_cash_flow, prev.free_cash_flow)
        prev_margin = safe_div(prev.operating_income, prev.revenue)
        if h.operating_margin is not None and prev_margin is not None:
            h.operating_margin_change = h.operating_margin - prev_margin
        h.piotroski, h.piotroski_tests = piotroski(cur, prev)
    if cur and oldest and oldest is not cur:
        span = (cur.end - oldest.end).days / 365.25
        h.revenue_growth_3y = annual_growth_rate(cur.revenue, oldest.revenue, span)
        h.eps_growth_3y = annual_growth_rate(cur.eps_diluted, oldest.eps_diluted, span)

    # Balance sheet: the most recent report, quarterly if available.
    for p in list(reversed(f.quarterly)) + list(reversed(f.annual)):
        if p.total_debt is not None or p.cash is not None:
            h.total_debt = p.total_debt if p.total_debt is not None else 0.0
            h.cash = p.cash if p.cash is not None else 0.0
            h.net_cash = h.cash - h.total_debt
            if p.equity is not None and p.equity > 0:
                h.debt_to_equity = h.total_debt / p.equity
            break
    if h.total_debt is None and f.total_debt is not None and f.total_cash is not None:
        h.total_debt, h.cash = f.total_debt, f.total_cash
        h.net_cash = f.total_cash - f.total_debt

    # Fall back to the vendor's headline ratios when statements are missing.
    if h.revenue_growth is None:
        h.revenue_growth = f.revenue_growth
    if h.operating_margin is None:
        h.operating_margin = f.operating_margin
    if h.gross_margin is None:
        h.gross_margin = f.gross_margin

    growth_score = weighted_mean(
        [
            (interp_score(h.revenue_growth, [-0.15, 0.0, 0.05, 0.15, 0.30], [8, 35, 55, 80, 97]), 0.6),
            (interp_score(h.eps_growth, [-0.30, 0.0, 0.08, 0.20, 0.40], [8, 35, 55, 80, 97]), 0.4),
        ]
    )
    margin = h.operating_margin if h.operating_margin is not None else h.net_margin
    profit_score = weighted_mean(
        [
            (interp_score(margin, [-0.10, 0.0, 0.08, 0.20, 0.35], [5, 25, 50, 80, 97]), 0.8),
            (interp_score(h.operating_margin_change, [-0.05, 0.0, 0.03], [25, 55, 85]), 0.2),
        ]
    )
    if h.net_cash is not None and h.net_cash >= 0:
        debt_score: float | None = 92.0
    else:
        debt_score = weighted_mean(
            [
                (interp_score(h.debt_to_equity, [0.0, 0.5, 1.0, 2.0, 4.0], [90, 75, 55, 30, 10]), 0.5),
                (interp_score(h.interest_coverage, [1.0, 3.0, 8.0, 20.0], [8, 40, 70, 95]), 0.5),
            ]
        )
    cash_score = weighted_mean(
        [
            (interp_score(h.fcf_margin, [-0.10, 0.0, 0.05, 0.15, 0.30], [5, 30, 55, 80, 97]), 0.75),
            (interp_score(h.fcf_growth, [-0.30, 0.0, 0.15], [25, 55, 85]), 0.25),
        ]
    )
    h.scores = {
        "growth": growth_score,
        "profit": profit_score,
        "debt": debt_score,
        "cash_flow": cash_score,
    }
    h.score = weighted_mean([(growth_score, 0.30), (profit_score, 0.30), (debt_score, 0.20), (cash_score, 0.20)])
    return h
