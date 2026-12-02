"""Every sentence Plainly shows about a stock is built here from templates.

Nothing is free-written: each function takes analytics results and fills a
fixed template, and returns the text together with the names of the data
points it used (`based_on`), so any sentence can be traced back to numbers.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from ..analytics.forecast import Forecast
from ..analytics.health import Health
from ..analytics.momentum import Momentum, PriceZone
from ..analytics.risk import Risk
from ..analytics.track_record import TrackRecord
from ..analytics.valuation import Valuation
from . import fmt

NOT_ENOUGH = "We do not have enough data for this yet."
DISCLAIMER = "Plainly is an educational tool, not financial advice. Prices can go down as well as up."
DEGRADED_NOTICE = (
    "Our data source is only partly answering right now, so a few checks are missing or rougher than "
    "usual. Try again in a few minutes for the full picture."
)
FORECAST_NOTE = "This is a range of possibilities, not a prediction."


@dataclass
class Sentence:
    text: str
    based_on: list[str] = field(default_factory=list)


# ------------------------------------------------------------------ vital signs
def track_record_sentence(t: TrackRecord) -> Sentence:
    r, b = t.returns.get("1Y"), t.benchmark_returns.get("1Y")
    if r is None:
        short = t.returns.get("6M")
        if short is None:
            return Sentence("It has not traded long enough to have a track record yet.")
        return Sentence(
            f"{fmt.up_down(short, 'Up', 'Down')} {fmt.pct(short)} in the past six months. "
            "It has not traded for a full year yet.",
            ["return_6m"],
        )
    move = f"{fmt.up_down(r, 'Up', 'Down')} {fmt.pct(r)} in the past year"
    if b is None:
        return Sentence(f"{move}.", ["return_1y"])
    gap = r - b
    market = f"the S&P 500's {'gain' if b >= 0 else 'loss'} of {fmt.pct(b)}"
    if abs(gap) < 0.05:
        text = f"{move}, about the same as the S&P 500."
    elif gap > 0:
        text = f"{move}, {'ahead of' if r >= 0 else 'a smaller fall than'} {market}."
    else:
        text = f"{move}, {'behind' if r >= 0 else 'worse than'} {market}."
    used = ["return_1y", "sp500_return_1y"]
    long_label = "5Y" if t.returns.get("5Y") is not None else "3Y"
    long_r, long_b = t.returns.get(long_label), t.benchmark_returns.get(long_label)
    if long_r is not None and long_b is not None and (long_r - long_b) * gap < 0 and abs(gap) >= 0.05:
        span = "five" if long_label == "5Y" else "three"
        side = "still beaten" if long_r > long_b else "trailed"
        text += f" Over {span} years it has {side} the market."
        used += [f"return_{long_label.lower()}", f"sp500_return_{long_label.lower()}"]
    return Sentence(text, used)


def price_tag_sentence(v: Valuation) -> Sentence:
    if v.label is None:
        return Sentence(NOT_ENOUGH)
    if v.dcf is not None and v.dcf_premium is not None:
        fair = fmt.money_whole(v.dcf.fair_value)
        rel = v.relative_premium
        if (
            rel is not None
            and v.dcf_premium * rel < 0
            and abs(v.dcf_premium) > 0.15
            and abs(rel) > 0.15
            and EXTREME_BELOW <= v.dcf_premium <= EXTREME_ABOVE
        ):
            # The two views disagree, so say both rather than quote one number.
            cash = "expensive" if v.dcf_premium > 0 else "cheap"
            profits = "cheaper" if rel < 0 else "pricier"
            return Sentence(
                f"Our cash-flow estimate ({fair} a share) says it is {cash}, but it is {profits} than usual "
                "compared with its profits and with similar companies.",
                ["price", "dcf_fair_value", "relative_premium"],
            )
        if v.dcf_premium > EXTREME_ABOVE:
            # Past this point a "fair value" figure stops being meaningful to quote.
            text = "The price is more than three times what its current profits and cash flow can explain."
        elif v.dcf_premium < EXTREME_BELOW:
            text = "The price is less than a third of what its current profits and cash flow suggest. Profits this high may not last."
        elif abs(v.dcf_premium) < 0.10:
            text = f"The price is close to our estimate of what it is worth ({fair} a share)."
        elif v.dcf_premium >= 0.95:
            text = f"Costs about {v.dcf_premium + 1:.1f} times our estimate of what it is worth ({fair} a share)."
        elif v.dcf_premium > 0:
            text = f"Costs about {fmt.pct(v.dcf_premium)} more than our estimate of what it is worth ({fair} a share)."
        else:
            text = f"Costs about {fmt.pct(v.dcf_premium)} less than our estimate of what it is worth ({fair} a share)."
        return Sentence(text, ["price", "dcf_fair_value"])
    pe = next((m for m in v.multiples if m.key == "pe"), None)
    if pe and pe.current and pe.own_median:
        usual = (
            "more than"
            if pe.current > pe.own_median * 1.1
            else ("less than" if pe.current < pe.own_median * 0.9 else "about the same as")
        )
        return Sentence(
            f"Investors pay ${pe.current:.0f} for every $1 of yearly profit, {usual} its usual ${pe.own_median:.0f}.",
            ["pe", "pe_own_median"],
        )
    if pe and pe.current and pe.peer_median:
        side = (
            "more than"
            if pe.current > pe.peer_median * 1.1
            else ("less than" if pe.current < pe.peer_median * 0.9 else "about the same as")
        )
        return Sentence(
            f"Investors pay ${pe.current:.0f} for every $1 of yearly profit, {side} similar companies (${pe.peer_median:.0f}).",
            ["pe", "pe_peer_median"],
        )
    words = {"Cheap": "low", "Fair": "about normal", "Pricey": "a little high", "Very pricey": "high"}
    return Sentence(
        f"Its price looks {words[v.label]} compared with its sales and with similar companies.",
        ["relative_premium"],
    )


EXTREME_ABOVE = 2.0  # price more than 3x the estimate
EXTREME_BELOW = -2 / 3  # price less than a third of the estimate


def fair_value_headline(name: str, premium: float) -> str:
    if premium > EXTREME_ABOVE:
        return f"{name}'s price is more than three times what its current profits and cash flow can explain."
    if premium < EXTREME_BELOW:
        return f"{name}'s price is less than a third of what its current profits and cash flow suggest."
    if abs(premium) < 0.10:
        return f"Today's price is close to our estimate of what {name} is worth."
    return f"Today's price is {fmt.pct(premium)} {'above' if premium > 0 else 'below'} our estimate of what {name} is worth."


DCF_SKIPPED = {
    "negative_fcf": "The company is spending more cash than it brings in, so we cannot estimate what it is worth from cash flow. We compare its price with its sales and with similar companies instead.",
    "financial": "Banks and similar companies handle cash differently, so a cash-flow estimate does not work for them. We compare the price with profits and with similar companies instead.",
    "debt_heavy": "This company carries so much debt (often from a lending arm) that a cash-flow estimate swings wildly. We compare the price with profits and with similar companies instead.",
    "no_value": "The company's cash flow and profits are too thin right now for a reliable estimate of what it is worth. We compare the price with similar companies instead.",
    "currency": "This company reports its results in another currency, so we do not estimate what it is worth from cash flow. We compare the price with profits and with similar companies instead.",
    "partial_data": "Our data source is only partly answering right now, so we cannot estimate what it is worth from cash flow. We compare the price with its own past instead.",
    "missing": NOT_ENOUGH,
}


def momentum_sentence(m: Momentum) -> Sentence:
    if m.above_sma200 is None:
        if m.above_sma50 is None:
            return Sentence(NOT_ENOUGH)
        side = "above" if m.above_sma50 else "below"
        return Sentence(f"The price is {side} its average of the past 50 days.", ["price", "sma50"])
    if m.above_sma200 and m.golden:
        text = "The price is above its long-term average and the trend is pointing up."
    elif m.above_sma200:
        text = "The price has climbed back above its long-term average, but the trend has not fully turned yet."
    elif m.golden:
        text = "The price has slipped below its long-term average and the trend is weakening."
    else:
        text = "The price is below its long-term average and the trend is pointing down."
    used = ["price", "sma200", "sma50"]
    if m.rsi is not None and m.rsi > 70:
        text += " It has risen fast lately and may be due for a pause."
        used.append("rsi")
    elif m.rsi is not None and m.rsi < 30:
        text += " It has fallen fast lately."
        used.append("rsi")
    return Sentence(text, used)


def health_sentence(h: Health) -> Sentence:
    if h.score is None:
        return Sentence(NOT_ENOUGH)
    parts: list[str] = []
    used: list[str] = []
    if h.revenue_growth is not None:
        if abs(h.revenue_growth) < 0.01:
            parts.append("Sales were flat last year")
        else:
            parts.append(f"Sales {fmt.up_down(h.revenue_growth, 'grew', 'fell')} {fmt.pct(h.revenue_growth)} last year")
        used.append("revenue_growth")
    margin = h.operating_margin
    if margin is not None:
        if margin > 0:
            parts.append(f"it keeps about {fmt.cents_per_dollar(margin)} of every dollar as profit")
        else:
            parts.append("it is losing money on its day-to-day business")
        used.append("operating_margin")
    text = (", and ".join(parts) + ".") if parts else ""
    if h.net_cash is not None:
        text += " It has more cash than debt." if h.net_cash >= 0 else " It owes more than it holds in cash."
        used.append("net_cash")
    return Sentence(text.strip() or NOT_ENOUGH, used)


def bumpiness_sentence(r: Risk) -> Sentence:
    if r.vol_annual is None:
        return Sentence(NOT_ENOUGH)
    parts, used = [], []
    if r.vol_ratio is not None:
        parts.append(f"Moves {fmt.times_as_much(r.vol_ratio)} the overall market.")
        used += ["volatility", "sp500_volatility"]
    if r.var_1m_dollars is not None:
        parts.append(
            f"A rough month could knock about {fmt.money(round(r.var_1m_dollars, -1), cents=False)} off a $1,000 investment."
        )
        used.append("value_at_risk_1m")
    return Sentence(" ".join(parts), used)


# -------------------------------------------------------------------- verdict
def _year_clause(r1y: float | None) -> tuple[str, int]:
    """(clause, mood) where mood is +1 good, 0 neutral, -1 bad."""
    if r1y is None:
        return "is still new to the market", 0
    if r1y > 0.25:
        return "has had a great year", 1
    if r1y > 0.07:
        return "has had a good year", 1
    if r1y > -0.07:
        return "has gone roughly sideways this year", 0
    if r1y > -0.25:
        return "has had a rough year", -1
    return "has fallen hard this year", -1


_PRICE_CLAUSE = {
    "Cheap": ("it looks cheap right now", 1),
    "Fair": ("its price looks fair", 1),
    "Pricey": ("it looks a little expensive right now", -1),
    "Very pricey": ("it looks expensive right now", -1),
    None: ("we cannot judge its price yet", 0),
}
# What is holding a stock back when the price itself is not the problem.
_WEAK_SPOT = {
    "business_health": "The business itself looks weak",
    "momentum": "The trend is pointing down",
    "bumpiness": "The ride is very bumpy",
    "track_record": "Its track record is weak",
}


def _action(state: str, price_label: str | None, levels: dict[str, int | None]) -> str:
    """The closing sentence. It always matches the actual reason for the verdict."""
    pricey = price_label in ("Pricey", "Very pricey")
    weakest = [k for k in _WEAK_SPOT if levels.get(k) == 1] or [k for k in _WEAK_SPOT if levels.get(k) == 2]
    if state == "attractive":
        if (levels.get("business_health") or 0) >= 4:
            return "The price looks reasonable for a business this strong."
        return "The overall picture looks good right now."
    if state == "fair":
        return "Buying in small amounts over time is the calmer move."
    if state == "wait":
        if pricey:
            return "Waiting for a lower price could pay off."
        if weakest:
            return f"{_WEAK_SPOT[weakest[0]]}, so there is no rush to get in."
        return "The picture is mixed, so there is no rush to get in."
    if pricey:
        return "The risk of a sharp drop is higher than usual right now."
    return "Several warning signs are showing at once, so the risk is higher than usual right now."


def headline(
    name: str,
    verdict_state: str | None,
    r1y: float | None,
    price_label: str | None,
    levels: dict[str, int | None] | None = None,
) -> Sentence:
    if verdict_state is None:
        return Sentence(f"We do not have enough data on {name} to give a verdict yet.")
    year, mood_a = _year_clause(r1y)
    price, mood_b = _PRICE_CLAUSE[price_label]
    joiner = "but" if mood_a * mood_b < 0 else "and"
    return Sentence(
        f"{name} {year}, {joiner} {price}. {_action(verdict_state, price_label, levels or {})}",
        ["return_1y", "price_tag_label", "verdict"],
    )


def reason_for(vital: str, sentence: Sentence, score: float) -> dict[str, object]:
    return {
        "vital": vital,
        "text": sentence.text,
        "direction": "positive" if score >= 55 else "negative" if score < 45 else "neutral",
        "based_on": sentence.based_on,
    }


def pick_reasons(
    sentences: dict[str, Sentence], scores: dict[str, float | None], weights: dict[str, float]
) -> list[dict[str, object]]:
    """Two to four reasons: the vital signs that moved the score the most."""
    ranked = sorted(
        ((weights[k] * abs(s - 50), k) for k, s in scores.items() if s is not None),
        reverse=True,
    )
    chosen = [k for impact, k in ranked[:3]]
    if len(ranked) > 3 and ranked[3][0] >= 4:  # a fourth only if it really mattered
        chosen.append(ranked[3][1])
    order = list(scores)
    return [reason_for(k, sentences[k], scores[k]) for k in sorted(chosen, key=order.index)]  # type: ignore[arg-type]


# ----------------------------------------------------------------- price zone
def zone_sentence(z: PriceZone | None) -> Sentence:
    if z is None:
        return Sentence(NOT_ENOUGH)
    lo, hi = fmt.money_whole(z.low), fmt.money_whole(z.high)
    if z.in_zone:
        return Sentence(
            f"The price is in its good price zone right now ({lo} to {hi}).",
            ["price", "support_levels", "dcf_fair_value"],
        )
    return Sentence(
        f"Historically, prices around {lo} to {hi} have been better entry points.",
        ["support_levels", "dcf_fair_value"],
    )


# ------------------------------------------------------------------- forecast
def forecast_caption(name: str, f: Forecast, end_date: date, today: date) -> Sentence:
    when = fmt.short_date(end_date, today) if f.horizon_days <= 30 else fmt.month_year(end_date, today)
    return Sentence(
        f"In most of our {f.paths:,} simulations, {name} ends up between {fmt.money_whole(f.end[10])} "
        f"and {fmt.money_whole(f.end[90])} by {when}. There is about a {round(f.prob_above * 100)}% "
        "chance it is higher than today.",
        ["forecast_p10", "forecast_p90", "forecast_prob_above"],
    )


# ------------------------------------------------------------------ coming up
def earnings_sentence(d: date, today: date) -> Sentence:
    return Sentence(
        f"The company reports its results on {fmt.short_date(d, today)}. Prices often move a lot around this date.",
        ["next_earnings_date"],
    )


def dividend_sentence(rate: float | None, yield_: float | None, ex_date: date | None, today: date) -> Sentence | None:
    if not yield_ or yield_ < 0.003:
        return None  # too small to matter to a beginner
    text = f"Pays shareholders about {fmt.money(yield_ * 1000, cents=False)} a year for every $1,000 invested."
    if ex_date and ex_date >= today:
        text += f" To get the next payment you need to own it before {fmt.short_date(ex_date, today)}."
    return Sentence(text, ["dividend_yield", "ex_dividend_date"])


# ------------------------------------------------------------------- what if
def what_if_sentence(
    name: str, amount: float, years: int, mode: str, value: float, market_value: float | None
) -> Sentence:
    span = "a year" if years == 1 else f"{years} years"
    if mode == "monthly":
        start = f"If you had put {fmt.money(amount, cents=False)} into {name} a little every month over the past {span}"
    else:
        start = f"If you had put {fmt.money(amount, cents=False)} into {name} {span} ago"
    text = f"{start}, it would be worth {fmt.money(value, cents=False)} today."
    if market_value is not None:
        text += f" The same money in the S&P 500 would be worth {fmt.money(market_value, cents=False)}."
    return Sentence(text, ["price_history", "sp500_history"])
