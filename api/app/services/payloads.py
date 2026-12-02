"""Turn an `Analysis` into the chart-ready JSON each API route returns.

Every chart payload carries its own plain-English `headline`, written from
the data by a template, so the frontend only has to draw.
"""

from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ..analytics import sentiment
from ..analytics import track_record as tr
from ..analytics.forecast import HORIZON_DAYS
from ..analytics.health import dot_color
from ..analytics.momentum import crossovers, sma
from ..analytics.risk import TRADING_DAYS, histogram
from ..analytics.score import VERDICT_LABELS
from ..config import get_scoring
from ..language import fmt
from ..language import templates as tpl
from ..providers import get_provider
from .analysis import Analysis, get_forecast
from .jsonable import clean

VITAL_META: dict[str, tuple[str, str]] = {
    "track_record": ("Track record", "How has it been doing?"),
    "price_tag": ("Price tag", "Is it cheap or expensive?"),
    "momentum": ("Momentum", "Is the trend helping or hurting?"),
    "business_health": ("Business health", "Is the company itself strong?"),
    "bumpiness": ("Bumpiness", "How wild is the ride?"),
}
RANGES: dict[str, tuple[str, pd.DateOffset | None]] = {
    "1W": ("the past week", pd.DateOffset(days=7)),
    "1M": ("the past month", pd.DateOffset(months=1)),
    "6M": ("the past six months", pd.DateOffset(months=6)),
    "1Y": ("the past year", pd.DateOffset(years=1)),
    "5Y": ("the past five years", pd.DateOffset(years=5)),
    "All": ("", None),
}


def _logo(ticker: str) -> str:
    return f"https://financialmodelingprep.com/image-stock/{ticker}.png"


def _pts(series: pd.Series, max_points: int = 260, digits: int = 2) -> list[dict[str, Any]]:
    return tr.to_points(series, max_points, digits)


def _window(series: pd.Series, offset: pd.DateOffset | None) -> pd.Series:
    if offset is None:
        return series
    start = series.index[-1] - offset
    return series.loc[series.index >= start]


# -------------------------------------------------------------------- summary
def _mini(a: Analysis, key: str) -> dict[str, Any] | None:
    if key == "track_record":
        return {"type": "sparkline", "points": _pts(_window(a.prices["close"], RANGES["1Y"][1]), 60)}
    if key == "price_tag":
        v = a.valuation
        if v is None or v.premium is None:
            return None
        cfg = get_scoring()["valuation"]
        # Needle position 0-1 across four equal segments: Cheap, Fair, Pricey, Very pricey.
        pos = float(
            np.interp(
                v.premium,
                [-0.5, cfg["cheap_below"], cfg["fair_below"], cfg["pricey_below"], 1.0],
                [0.02, 0.25, 0.5, 0.75, 0.98],
            )
        )
        return {"type": "gauge", "value": pos, "label": v.label}
    if key == "momentum":
        return {"type": "trend", "direction": a.momentum.trend}
    if key == "business_health":
        if a.health is None or a.health.score is None:
            return None
        labels = {"growth": "Growth", "profit": "Profit", "debt": "Debt", "cash_flow": "Cash flow"}
        return {
            "type": "dots",
            "dots": [{"key": k, "label": labels[k], "color": dot_color(a.health.scores.get(k))} for k in labels],
        }
    if key == "bumpiness":
        if a.risk.vol_annual is None:
            return None
        return {"type": "wave", "amplitude": float(np.interp(a.risk.vol_annual, [0.08, 0.80], [0.08, 1.0]))}
    return None


def _coming_up(a: Analysis) -> dict[str, Any]:
    today = date.today()
    out: dict[str, Any] = {"earnings": None, "dividend": None}
    nxt = a.calendar.next_earnings
    if nxt and nxt >= today:
        out["earnings"] = {"date": nxt, "text": tpl.earnings_sentence(nxt, today).text}
    f = a.fundamentals
    div = tpl.dividend_sentence(f.dividend_rate, f.dividend_yield, a.calendar.ex_dividend, today)
    if div:
        out["dividend"] = {
            "yield": f.dividend_yield,
            "ex_date": a.calendar.ex_dividend if a.calendar.ex_dividend and a.calendar.ex_dividend >= today else None,
            "text": div.text,
        }
    return out


def summary(a: Analysis) -> dict[str, Any]:
    q = a.quote
    change = q.price - q.previous_close if q.previous_close else None
    close = a.prices["close"]
    year = close.tail(TRADING_DAYS)

    vitals = []
    for key, (name, question) in VITAL_META.items():
        st = a.statuses[key]
        vitals.append(
            {
                "id": key,
                "name": name,
                "question": question,
                "available": st is not None,
                "status": st.word if st else None,
                "tone": st.tone if st else "neutral",
                "level": st.level if st else None,
                "score": round(a.scores[key]) if a.scores[key] is not None else None,
                "sentence": a.sentences[key].text,
                "based_on": a.sentences[key].based_on,
                "mini": _mini(a, key),
            }
        )

    zone = None
    if a.zone is not None:
        zs = tpl.zone_sentence(a.zone)
        zone = {
            "low": a.zone.low,
            "high": a.zone.high,
            "in_zone": a.zone.in_zone,
            "text": zs.text,
            "based_on": a.zone.basis,
            "low_52w": float(year.min()),
            "high_52w": float(year.max()),
            "price": q.price,
        }

    return clean(
        {
            "ticker": a.ticker,
            "name": a.name,
            "full_name": a.profile.name,
            "description": a.description,
            "logo_url": _logo(a.ticker),
            "exchange": a.profile.exchange,
            "sector": a.profile.sector,
            "industry": a.profile.industry,
            "kind": "fund" if a.is_fund else "stock",
            "price": q.price,
            "change": change,
            "change_pct": change / q.previous_close if change is not None and q.previous_close else None,
            "as_of": q.as_of,
            "currency": a.profile.currency,
            "verdict": {
                "state": a.verdict.state,
                "label": a.verdict.label or "Not enough data yet",
                "tone": a.verdict.tone,
                "score": round(a.overall) if a.overall is not None else None,
                "headline": a.headline.text,
                "reasons": a.reasons,
                "rules": a.verdict.rules,
            },
            "zone": zone,
            "vitals": vitals,
            "coming_up": _coming_up(a),
            "sparkline": [p["v"] for p in _pts(year, 40)],
            "disclaimer": tpl.DISCLAIMER,
            "degraded": a.degraded,
            "notice": tpl.DEGRADED_NOTICE if a.degraded else None,
        }
    )


# ------------------------------------------------------------------ price chart
def price_chart(a: Analysis) -> dict[str, Any]:
    close = a.prices["close"]
    ranges: dict[str, Any] = {}
    for key, (words, offset) in RANGES.items():
        w = _window(close, offset)
        if len(w) < 2 or (offset is not None and len(w) == len(close) and key not in ("1W", "1M")):
            # History is shorter than this range: it would just repeat "All".
            if key != "All":
                continue
        change = float(w.iloc[-1] / w.iloc[0] - 1)
        span = words or f"since {w.index[0]:%B %Y}"
        if abs(change) < 0.005:
            headline = f"{a.name} is about flat over {span}." if words else f"{a.name} is about flat {span}."
        else:
            direction = fmt.up_down(change)
            headline = (
                f"{a.name} is {direction} {fmt.pct(change)} over {span}."
                if words
                else f"{a.name} is {direction} {fmt.pct(change)} {span}."
            )
        ranges[key] = {
            "points": _pts(w, 240),
            "start": float(w.iloc[0]),
            "change_pct": change,
            "headline": headline,
        }
    first = close.index[0].date()
    markers = [{"t": d, "label": "Earnings day", "kind": "earnings"} for d in a.calendar.past_earnings if d >= first]
    peak = close.idxmax()
    markers.append(
        {"t": peak.date(), "label": "All-time high" if len(close) > 2000 else "Highest price", "kind": "high"}
    )
    return clean({"ranges": ranges, "markers": markers, "default_range": "1Y" if "1Y" in ranges else "All"})


# ---------------------------------------------------------------- vital sections
def _track_section(a: Analysis) -> list[dict[str, Any]]:
    adj, bench = a.prices["adj_close"], a.bench["adj_close"]
    charts: list[dict[str, Any]] = []

    # You vs. the market
    versions: dict[str, Any] = {}
    for label, months in (("1Y", 12), ("5Y", 60)):
        if a.track.returns.get(label) is None:
            continue
        s = tr.growth_of(adj, months)
        b = tr.growth_of(bench.reindex(s.index).ffill().bfill(), months) if len(s) else s
        if s.empty or b.empty:
            continue
        end_s, end_b = float(s.iloc[-1]), float(b.iloc[-1])
        span = "a year" if months == 12 else "five years"
        verb = "beat" if end_s > end_b * 1.01 else "trailed" if end_s < end_b * 0.99 else "matched"
        versions[label] = {
            "stock": _pts(s, 200),
            "market": _pts(b, 200),
            "stock_end": end_s,
            "market_end": end_b,
            "headline": (
                f"{a.name} {verb} the S&P 500 over {span}: $1,000 became "
                f"{fmt.money(end_s, cents=False)}, versus {fmt.money(end_b, cents=False)}."
            ),
        }
    if versions:
        charts.append({"id": "vs_market", "glossary": "sp500", "versions": versions})

    # Monthly returns calendar
    monthly = tr.monthly_returns(adj).tail(24)
    if len(monthly) >= 6:
        last12 = monthly.tail(12)
        charts.append(
            {
                "id": "monthly_returns",
                "glossary": "total_return",
                "headline": f"Up in {int((last12 > 0).sum())} of the last {len(last12)} months.",
                "months": [{"month": ts.strftime("%Y-%m"), "value": float(v)} for ts, v in monthly.items()],
            }
        )

    # Drawdown
    window = adj.tail(5 * TRADING_DAYS)
    dd = tr.max_drawdown(window)
    if dd is not None:
        if dd.recovered is not None and dd.months_to_recover is not None:
            tail = f"It took {fmt.months_words(dd.months_to_recover)} to recover."
        else:
            tail = "It has not fully recovered yet."
        charts.append(
            {
                "id": "drawdown",
                "glossary": "max_drawdown",
                "headline": f"The worst drop was {fmt.pct(dd.depth)} in {dd.trough.year}. {tail}",
                "points": _pts(tr.drawdown_series(window), 260, 4),
                "worst": {"t": dd.trough.date(), "depth": dd.depth},
            }
        )
    return charts


def _price_tag_section(a: Analysis) -> list[dict[str, Any]]:
    v = a.valuation
    if v is None:
        return []
    charts: list[dict[str, Any]] = []

    if v.dcf is not None and v.dcf_premium is not None:
        charts.append(
            {
                "id": "fair_value",
                "glossary": "fair_value",
                "headline": tpl.fair_value_headline(a.name, v.dcf_premium),
                "price": v.price,
                "fair_value": v.dcf.fair_value,
                "low": v.fair_value_low,
                "high": v.fair_value_high,
                "premium": v.dcf_premium,
            }
        )
    elif v.dcf_skipped:
        charts.append(
            {
                "id": "fair_value",
                "glossary": "fair_value",
                "unavailable": tpl.DCF_SKIPPED[v.dcf_skipped],
                "reason": v.dcf_skipped,
            }
        )

    pe = next((m for m in v.multiples if m.key == "pe"), None)
    if v.pe_history is not None and pe and pe.current:
        lo, hi = float(v.pe_history.quantile(0.25)), float(v.pe_history.quantile(0.75))
        cap = get_scoring()["valuation"]["pe_history_cap"]
        where = (
            "more than usual" if pe.current > hi else "less than usual" if pe.current < lo else "about the usual amount"
        )
        charts.append(
            {
                "id": "pe_history",
                "glossary": "pe",
                "headline": f"Investors are paying {where} for each dollar of {a.name}'s profit.",
                # End the line on today's reading so it matches the number shown elsewhere.
                "points": _pts(v.pe_history, 200, 1)[:-1]
                + [{"t": a.today.strftime("%Y-%m-%d"), "v": round(min(pe.current, cap), 1)}],
                "capped_at": cap if float(v.pe_history.max()) >= cap else None,
                "band": {"low": lo, "high": hi},
                "median": float(v.pe_history.median()),
                "current": pe.current,
            }
        )

    if len(a.peers) >= 2:
        f = a.fundamentals

        def rows(mine: float | None, attr: str) -> list[dict[str, Any]]:
            data = [{"ticker": a.ticker, "name": a.name, "value": mine, "is_self": True}]
            data += [{"ticker": p.ticker, "name": p.name, "value": getattr(p, attr), "is_self": False} for p in a.peers]
            return data

        def rank_headline(data: list[dict[str, Any]], more: str, less: str, same: str) -> str:
            mine = data[0]["value"]
            others = [d["value"] for d in data[1:] if d["value"] is not None and d["value"] > -5]
            if mine is None or len(others) < 2:
                return tpl.NOT_ENOUGH
            median = float(np.median(others))
            if mine > median * 1.1:
                return more
            if mine < median * 0.9:
                return less
            return same

        pe_rows = [
            dict(r, value=(r["value"] if r["value"] and r["value"] > 0 else None))
            for r in rows(f.trailing_pe, "trailing_pe")
        ]
        growth_rows = rows(f.revenue_growth, "revenue_growth")
        margin_rows = rows(f.operating_margin, "operating_margin")
        metrics = {
            "pe": {
                "label": "Price vs. profits",
                "format": "multiple",
                "rows": pe_rows,
                "headline": rank_headline(
                    pe_rows,
                    f"Investors pay more for each dollar of {a.name}'s profit than for most similar companies.",
                    f"Investors pay less for each dollar of {a.name}'s profit than for most similar companies.",
                    f"{a.name} is priced about the same as similar companies.",
                ),
            },
            "growth": {
                "label": "Growth",
                "format": "percent",
                "rows": growth_rows,
                "headline": rank_headline(
                    growth_rows,
                    f"{a.name}'s sales are growing faster than most similar companies.",
                    f"{a.name}'s sales are growing slower than most similar companies.",
                    f"{a.name}'s sales are growing about as fast as similar companies.",
                ),
            },
            "margin": {
                "label": "Profit margin",
                "format": "percent",
                "rows": margin_rows,
                "headline": rank_headline(
                    margin_rows,
                    f"{a.name} keeps more of each sales dollar as profit than most similar companies.",
                    f"{a.name} keeps less of each sales dollar as profit than most similar companies.",
                    f"{a.name} keeps about as much of each sales dollar as similar companies.",
                ),
            },
        }
        metrics = {k: m for k, m in metrics.items() if m["headline"] != tpl.NOT_ENOUGH}
        if metrics:
            charts.append({"id": "peers", "glossary": "pe", "metrics": metrics})
    return charts


def _momentum_section(a: Analysis) -> list[dict[str, Any]]:
    close = a.prices["close"]
    m = a.momentum
    charts: list[dict[str, Any]] = []
    start = close.index[-1] - pd.DateOffset(months=18)
    window = close.loc[close.index >= start]
    crosses = [c for c in crossovers(close) if c.date >= window.index[0]]
    last = m.last_cross
    if last is not None and last.date >= window.index[0]:
        headline = f"The trend turned {last.kind} in {last.date:%B %Y}."
    elif m.above_sma200 is not None:
        headline = f"The price is {'above' if m.above_sma200 else 'below'} its long-term average."
    else:
        headline = "There is not enough history to draw the long-term trend yet."
    if m.above_sma200 is not None and last is not None and last.date >= window.index[0]:
        headline += f" The price is now {'above' if m.above_sma200 else 'below'} its long-term average."
    charts.append(
        {
            "id": "trend",
            "glossary": "moving_average",
            "headline": headline,
            "price": _pts(window, 220),
            "sma50": _pts(sma(close, 50).loc[window.index].dropna(), 220),
            "sma200": _pts(sma(close, 200).loc[window.index].dropna(), 220),
            "zone": {"low": a.zone.low, "high": a.zone.high} if a.zone else None,
            "crossovers": [
                {"t": c.date.date(), "label": f"Trend turned {c.kind} here", "kind": c.kind} for c in crosses[-3:]
            ],
        }
    )
    if m.rsi is not None:
        if m.rsi > 70:
            text = "It has risen fast lately and looks overheated."
        elif m.rsi < 30:
            text = "It has fallen fast lately and looks washed out."
        else:
            text = "Buying and selling pressure are in the normal range."
        charts.append({"id": "rsi", "glossary": "rsi", "headline": text, "value": m.rsi})
    return charts


def _health_section(a: Analysis) -> list[dict[str, Any]]:
    h, f = a.health, a.fundamentals
    if h is None:
        return []
    charts: list[dict[str, Any]] = []
    years = [p for p in f.annual if p.revenue is not None][-5:]
    if len(years) >= 2:
        first, last = years[0], years[-1]
        verb = "grown" if last.revenue >= first.revenue else "shrunk"
        span = fmt.months_words((last.end - first.end).days / 30.44)
        bars = []
        for i, p in enumerate(years):
            g = (p.revenue / years[i - 1].revenue - 1) if i > 0 and years[i - 1].revenue else None
            bars.append({"label": str(p.end.year), "revenue": p.revenue, "profit": p.net_income, "growth": g})
        charts.append(
            {
                "id": "revenue_profit",
                "glossary": "revenue",
                "headline": f"Sales have {verb} from {fmt.big_money(first.revenue)} to {fmt.big_money(last.revenue)} in {span}.",
                "bars": bars,
            }
        )
        margins = [
            {
                "label": str(p.end.year),
                "gross": p.gross_profit / p.revenue if p.gross_profit is not None and p.revenue else None,
                "operating": p.operating_income / p.revenue if p.operating_income is not None and p.revenue else None,
            }
            for p in years
        ]
        if h.operating_margin is not None:
            caption = (
                f"Keeps about {fmt.cents_per_dollar(h.operating_margin)} of every dollar of sales as profit."
                if h.operating_margin > 0
                else "It spends more running the business than it brings in from sales."
            )
            charts.append({"id": "margins", "glossary": "operating_margin", "headline": caption, "years": margins})
    if h.total_debt is not None and h.cash is not None:
        charts.append(
            {
                "id": "debt_cash",
                "glossary": "net_cash",
                "headline": "Has more cash than debt." if h.net_cash >= 0 else "Has more debt than cash.",
                "debt": h.total_debt,
                "cash": h.cash,
            }
        )
    fcf = [p for p in f.annual if p.free_cash_flow is not None][-5:]
    if fcf:
        latest = fcf[-1].free_cash_flow
        charts.append(
            {
                "id": "free_cash_flow",
                "glossary": "free_cash_flow",
                "label": "Real cash the business generates",
                "headline": (
                    f"The business generated {fmt.big_money(latest)} in spare cash last year."
                    if latest > 0
                    else f"The business spent {fmt.big_money(-latest)} more cash than it brought in last year."
                ),
                "bars": [{"label": str(p.end.year), "value": p.free_cash_flow} for p in fcf],
            }
        )
    return charts


def _bumpiness_section(a: Analysis) -> list[dict[str, Any]]:
    r = a.risk
    charts: list[dict[str, Any]] = []
    stock = np.log(a.prices["adj_close"]).diff().dropna().tail(2 * TRADING_DAYS)
    market = np.log(a.bench["adj_close"]).diff().dropna().tail(2 * TRADING_DAYS)
    if r.vol_ratio is not None and len(stock) > 60:
        h = histogram(stock, market)
        charts.append(
            {
                "id": "daily_moves",
                "glossary": "volatility",
                "headline": f"Moves {fmt.times_as_much(r.vol_ratio)} the market.",
                "bins": [
                    {"x": x, "stock": s, "market": m}
                    for x, s, m in zip(h["bins"], h["stock"], h["market"], strict=True)
                ],
            }
        )
    if r.garch is not None:
        vol = (r.garch.conditional_vol * np.sqrt(TRADING_DAYS)).tail(2 * TRADING_DAYS)
        now, usual = r.garch.current_vol_annual, r.garch.long_run_vol_annual
        ratio = now / usual if usual else 1.0
        if ratio > 1.15:
            text = "Right now the ride is bumpier than usual."
        elif ratio < 0.85:
            text = "Right now the ride is calmer than usual."
        else:
            text = "Right now the ride is about as bumpy as usual."
        charts.append(
            {
                "id": "volatility",
                "glossary": "garch",
                "headline": text,
                "points": _pts(vol, 200, 4),
                "now": now,
                "usual": usual,
            }
        )
    if r.var_1m_dollars is not None:
        loss = round(r.var_1m_dollars, -1)
        charts.append(
            {
                "id": "worst_case",
                "glossary": "var",
                "headline": f"In a rough month, $1,000 could shrink to about {fmt.money(1000 - loss, cents=False)}.",
                "amount": 1000,
                "loss": loss,
                "remaining": 1000 - loss,
                "note": "A rough month here means one of the worst 1 in 20.",
            }
        )
    return charts


def sections(a: Analysis) -> dict[str, Any]:
    return clean(
        {
            "track_record": _track_section(a),
            "price_tag": _price_tag_section(a),
            "momentum": _momentum_section(a),
            "business_health": _health_section(a),
            "bumpiness": _bumpiness_section(a),
        }
    )


# -------------------------------------------------------------------- forecast
def forecast(a: Analysis, horizon: str) -> dict[str, Any]:
    f, backtest = get_forecast(a, horizon)
    if f is None:
        return {"available": False, "message": tpl.NOT_ENOUGH, "horizon": horizon}
    last = a.prices.index[-1]
    future = pd.bdate_range(last, periods=HORIZON_DAYS[horizon] + 1)
    dates = [future[d].date() for d in f.days]
    caption = tpl.forecast_caption(a.name, f, dates[-1], last.date())
    history = _window(a.prices["close"], pd.DateOffset(years=1))

    tested = None
    if backtest is not None:
        used = next(r for r in backtest.results if r.method == f.method)
        tested = {
            "windows": used.windows,
            "coverage_80": used.coverage_80,
            "text": (
                f"We tested this on {used.windows} past months for {a.name}. The real price landed "
                f"inside our range {round(used.coverage_80 * 100)}% of the time (the goal is 80%)."
            ),
        }
    targets = None
    fu = a.fundamentals
    if fu.target_low and fu.target_high and fu.target_mean:
        targets = {
            "low": fu.target_low,
            "mean": fu.target_mean,
            "high": fu.target_high,
            "count": fu.analyst_count,
            "price": a.price,
            "headline": (
                f"Wall Street analysts expect {fmt.money_whole(fu.target_mean)} on average a year from now, "
                f"with guesses from {fmt.money_whole(fu.target_low)} to {fmt.money_whole(fu.target_high)}."
            ),
        }
    return clean(
        {
            "available": True,
            "horizon": horizon,
            "method": f.method,
            "paths": f.paths,
            "start": f.start,
            "history": _pts(history, 180),
            "cone": [{"t": dates[i], **{f"p{p}": f.bands[p][i] for p in f.bands}} for i in range(len(dates))],
            "sample_paths": f.sample_paths,
            "end": {"low": f.end[10], "mid": f.end[50], "high": f.end[90], "date": dates[-1]},
            "prob_above": f.prob_above,
            "caption": caption.text,
            "note": tpl.FORECAST_NOTE,
            "tested": tested,
            "analyst_targets": targets,
        }
    )


# -------------------------------------------------------------------- simulate
def simulate(a: Analysis, amount: float, mode: str, years: int) -> dict[str, Any]:
    adj = a.prices["adj_close"]
    months = years * 12
    if tr.period_return(adj, months) is None:
        return {"available": False, "message": f"{a.name} has not traded for {years} years yet.", "years": years}
    lump = tr.lump_sum_value(adj, months, 1.0)
    bench = a.bench["adj_close"].reindex(lump.index).ffill().bfill()
    series = {
        "lump": lump,
        "monthly": tr.dca_value(adj, months, 1.0),
        "market_lump": tr.lump_sum_value(bench, months, 1.0),
        "market_monthly": tr.dca_value(bench, months, 1.0),
    }
    ends = {k: float(s.iloc[-1]) for k, s in series.items()}
    key = "monthly" if mode == "monthly" else "lump"
    sentence = tpl.what_if_sentence(a.name, amount, years, key, ends[key] * amount, ends[f"market_{key}"] * amount)
    idx = np.unique(np.linspace(0, len(lump) - 1, min(len(lump), 200)).round().astype(int))
    return clean(
        {
            "available": True,
            "years": years,
            "amount": amount,
            "mode": key,
            "dates": [lump.index[i].date() for i in idx],
            # Value of $1 over time; multiply by the chosen amount.
            "per_dollar": {k: [round(float(s.iloc[i]), 5) for i in idx] for k, s in series.items()},
            "multiples": ends,
            "value": ends[key] * amount,
            "market_value": ends[f"market_{key}"] * amount,
            "sentence": sentence.text,
        },
        digits=5,
    )


# ------------------------------------------------------------------------ news
def news(a: Analysis) -> dict[str, Any]:
    try:
        items = get_provider().get_news(a.ticker, 12)
    except Exception:
        items = []
    out = []
    for n in items:
        score, source = n.sentiment_score, n.sentiment_source
        if score is None:
            score = sentiment.lexicon_score(f"{n.title}. {n.summary or ''}")
            source = "word list"
        out.append(
            {
                "title": n.title,
                "summary": n.summary,
                "url": n.url,
                "source": n.source,
                "published_at": n.published_at,
                "sentiment": sentiment.label(score),
                "sentiment_score": score,
                "sentiment_source": source,
            }
        )
    out.sort(key=lambda x: x["published_at"], reverse=True)
    seen_titles: set[str] = set()
    out = [n for n in out if not (n["title"].lower() in seen_titles or seen_titles.add(n["title"].lower()))]
    # Vendor feeds mix in loosely related stories. Stories that name the company in
    # the headline come first, then ones that name it in the summary.
    first_word = a.name.split()[0].lower()
    needles = [a.name.lower(), first_word] if len(first_word) > 3 else [a.name.lower()]

    def relevance(n: dict[str, Any]) -> int:
        title, body = n["title"].lower(), (n["summary"] or "").lower()
        if any(k in title for k in needles) or f"{a.ticker.lower()} " in f"{title} ":
            return 2
        return 1 if any(k in body for k in needles) else 0

    in_title = [n for n in out if relevance(n) == 2]
    related = [n for n in out if relevance(n) >= 1]
    if len(in_title) >= 3:
        out = in_title
    elif len(related) >= 3:
        out = sorted(related, key=relevance, reverse=True)
    else:
        out = sorted(out, key=relevance, reverse=True)
    month = _window(a.prices["close"], pd.DateOffset(days=30))
    cutoff = month.index[0]
    recent = [n for n in out if pd.Timestamp(n["published_at"]).tz_localize(None) >= cutoff]
    counts = {k: sum(1 for n in recent if n["sentiment"] == k) for k in ("Positive", "Neutral", "Negative")}
    change = float(month.iloc[-1] / month.iloc[0] - 1)
    if not recent:
        headline = "No recent news found."
    else:
        mood = max(counts, key=lambda k: counts[k])
        tone = {"Positive": "Mostly good news", "Neutral": "Mostly neutral news", "Negative": "Mostly bad news"}[mood]
        move = (
            "the price held about steady"
            if abs(change) < 0.03
            else f"the price {fmt.up_down(change, 'rose', 'fell')} {fmt.pct(change)}"
        )
        headline = f"{tone} lately, and {move} over the past month."
    return clean(
        {
            "items": out[:5],
            "strip": {
                "prices": _pts(month, 40),
                "dots": [
                    {
                        "t": pd.Timestamp(n["published_at"]).date(),
                        "sentiment": n["sentiment"].lower(),
                        "title": n["title"],
                    }
                    for n in recent
                ],
                "headline": headline,
            },
            "counts": counts,
        }
    )


# ------------------------------------------------------------ model validation
_VALIDATION_FILE = Path(__file__).resolve().parent.parent / "data" / "model_validation.json"


@lru_cache
def model_validation() -> dict[str, Any] | None:
    """Evidence from `scripts/validate_models.py`, with a plain sentence for each finding."""
    if not _VALIDATION_FILE.exists():
        return None
    raw = json.loads(_VALIDATION_FILE.read_text())
    labels = {
        "gbm": "Bell-curve simulation",
        "bootstrap": "Reshuffled history",
        "fhs": "Volatility model with real shocks",
    }
    month = [r for r in raw["forecast"]["results"] if r["horizon_days"] == 21]
    best = min(month, key=lambda r: r["error"]) if month else None
    forecast_text = None
    if best:
        forecast_text = (
            f"Across {best['forecasts']:,} past one-month forecasts on {best['stocks']} stocks, the real price "
            f"landed inside our main range {round(best['inside_80_range'] * 100)}% of the time. The goal is 80%."
        )
    horizons = raw["score"]["horizons"]
    reliable = [h for h in horizons if h["t_stat"] is not None and abs(h["t_stat"]) >= 2]
    if not reliable:
        score_text = (
            "In our test, higher-scoring stocks did not reliably do better than lower-scoring ones over the "
            "next 3 to 12 months. Treat the score as a summary of how a stock looks today, not as a forecast."
        )
    elif all(h["high_minus_low"] > 0 for h in reliable):
        score_text = "In our test, higher-scoring stocks went on to do somewhat better than lower-scoring ones. Past patterns can stop working."
    else:
        score_text = "In our test, higher-scoring stocks went on to do worse than lower-scoring ones. Treat the score as a summary of today, not as a forecast."
    val = raw["valuation"]
    value_text = (
        f"Our estimates of what companies are worth are cautious. Among {val['with_estimate']} large companies, "
        f"the typical one trades {round(abs(val['median_price_vs_estimate']) * 100)}% "
        f"{'above' if val['median_price_vs_estimate'] > 0 else 'below'} our estimate."
    )
    return {
        "generated_at": raw["generated_at"],
        "stocks": raw["stocks"],
        "limits": raw["limits"],
        "forecast": {
            "text": forecast_text,
            "rows": [dict(r, label=labels[r["method"]]) for r in raw["forecast"]["results"]],
        },
        "score": {
            "text": score_text,
            "covers": raw["score"]["covers"],
            "share_of_score": raw["score"]["share_of_score"],
            "period": f"{raw['score']['first_month']} to {raw['score']['last_month']}",
            "rows": [
                {
                    "months": h["months"],
                    "high": h["average_extra_return_vs_market"]["high"],
                    "middle": h["average_extra_return_vs_market"]["middle"],
                    "low": h["average_extra_return_vs_market"]["low"],
                    "high_minus_low": h["high_minus_low"],
                    "reliable": h["t_stat"] is not None and abs(h["t_stat"]) >= 2,
                }
                for h in horizons
            ],
        },
        "valuation": {"text": value_text, **val},
    }


# --------------------------------------------------------------------- details
def details(a: Analysis) -> dict[str, Any]:
    f, v, h, r, m = a.fundamentals, a.valuation, a.health, a.risk, a.momentum

    def stat(label: str, value: Any, kind: str, glossary: str | None = None) -> dict[str, Any]:
        return {"label": label, "value": value, "format": kind, "glossary": glossary}

    stats = [
        stat("Company value", a.quote.market_cap, "big_money", "market_cap"),
        stat("Price vs. profits", f.trailing_pe, "multiple", "pe"),
        stat("Price vs. expected profits", f.forward_pe, "multiple", "forward_pe"),
        stat("Price vs. sales", f.price_to_sales, "multiple", "ps"),
        stat("Business value vs. cash profits", f.ev_ebitda, "multiple", "ev_ebitda"),
        stat("52-week high", m.high_52w, "money", None),
        stat("52-week low", m.low_52w, "money", None),
        stat("50-day average", m.sma50, "money", "moving_average"),
        stat("200-day average", m.sma200, "money", "moving_average"),
        stat("Recent buying pressure (0-100)", m.rsi, "number", "rsi"),
        stat("Moves vs. the market", r.beta, "multiple", "beta"),
        stat("Yearly swings", r.vol_annual, "percent", "volatility"),
        stat("Worst fall in 5 years", r.max_drawdown, "percent", "max_drawdown"),
        stat("Dividend each year", f.dividend_yield, "percent", "dividend"),
    ]
    if h is not None:
        stats += [
            stat("Sales growth (1 year)", h.revenue_growth, "percent", "revenue"),
            stat("Sales growth (3 years, per year)", h.revenue_growth_3y, "percent", "cagr"),
            stat("Profit per share growth (1 year)", h.eps_growth, "percent", "eps"),
            stat("Profit before costs of running the business", h.gross_margin, "percent", "gross_margin"),
            stat("Profit from the day-to-day business", h.operating_margin, "percent", "operating_margin"),
            stat("Debt compared with owners' money", h.debt_to_equity, "multiple", "debt_to_equity"),
            stat("Times profit covers interest", h.interest_coverage, "multiple", "interest_coverage"),
        ]
        if h.piotroski is not None and (h.piotroski_tests or 0) >= 7:
            stats.append(
                stat(f"Financial strength checks passed (of {h.piotroski_tests})", h.piotroski, "number", "piotroski")
            )

    dcf = None
    if v is not None and v.dcf is not None and v.dcf_inputs is not None:
        i = v.dcf_inputs
        sources = {
            "analyst_sales": "what analysts expect for sales",
            "analyst_long_term": "analysts' long-term estimate",
            "analyst_earnings": "what analysts expect for profits",
            "history": "the company's recent sales growth",
            "default": "a cautious default",
        }
        sens = v.sensitivity or {}
        dcf = {
            "fair_value": v.dcf.fair_value,
            "low": v.fair_value_low,
            "high": v.fair_value_high,
            "price": v.price,
            "assumptions": [
                stat(
                    "Starting yearly cash (average of spare cash and profit)", i.base_fcf, "big_money", "free_cash_flow"
                ),
                stat("Spare cash, last 12 months", v.fcf_ttm, "big_money", "free_cash_flow"),
                stat("Profit, last 12 months", v.net_income_ttm, "big_money", None),
                stat(
                    f"Growth in year 1 (from {sources.get(v.growth_source or '', 'estimates')})",
                    i.growth_start,
                    "percent",
                    None,
                ),
                stat(f"Growth after year {i.years}", i.terminal_growth, "percent", "terminal_growth"),
                stat("Years projected", i.years, "number", "dcf"),
                stat("Yearly return investors require", i.discount_rate, "percent", "wacc"),
                stat("Safe interest rate (10-year Treasury)", v.risk_free, "percent", None),
                stat(
                    "Extra return for owning stocks",
                    get_scoring()["valuation"]["equity_risk_premium"],
                    "percent",
                    "equity_risk_premium",
                ),
                stat("Moves vs. the market (adjusted)", v.beta_used, "multiple", "beta"),
                stat("Debt minus cash", i.net_debt, "big_money", "net_cash"),
            ],
            "sensitivity": {
                "growth": sens.get("growth"),
                "discount_rate": sens.get("discount_rate"),
                "values": sens.get("values"),
                "headline": "Our estimate changes a lot with small changes in what we assume.",
            },
        }
    elif v is not None and v.dcf_skipped:
        dcf = {"unavailable": tpl.DCF_SKIPPED[v.dcf_skipped], "reason": v.dcf_skipped}

    multiples = []
    if v is not None:
        names = {
            "pe": "Price vs. profits",
            "forward_pe": "Price vs. expected profits",
            "ev_ebitda": "Business value vs. cash profits",
            "ps": "Price vs. sales",
        }
        multiples = [
            {
                "key": mu.key,
                "label": names[mu.key],
                "current": mu.current,
                "own_median": mu.own_median,
                "peer_median": mu.peer_median,
            }
            for mu in v.multiples
        ]

    peers = [
        {
            "ticker": p.ticker,
            "name": p.name,
            "market_cap": p.market_cap,
            "pe": p.trailing_pe,
            "forward_pe": p.forward_pe,
            "ps": p.price_to_sales,
            "growth": p.revenue_growth,
            "margin": p.operating_margin,
        }
        for p in a.peers
    ]
    if peers:
        peers.insert(
            0,
            {
                "ticker": a.ticker,
                "name": a.name,
                "market_cap": a.quote.market_cap,
                "pe": f.trailing_pe,
                "forward_pe": f.forward_pe,
                "ps": f.price_to_sales,
                "growth": f.revenue_growth,
                "margin": f.operating_margin,
                "is_self": True,
            },
        )

    _, backtest = get_forecast(a, "1m")
    forecast_test = None
    if backtest is not None:
        labels = {
            "gbm": "Bell-curve simulation",
            "bootstrap": "Reshuffled history",
            "fhs": "Volatility model with real shocks",
        }
        forecast_test = {
            "horizon_days": backtest.horizon_days,
            "best": backtest.best,
            "headline": "We replayed the past, using only what was known at the time, to see how often our ranges held.",
            "methods": [
                {
                    "method": res.method,
                    "label": labels[res.method],
                    "windows": res.windows,
                    "coverage_80": res.coverage_80,
                    "coverage_50": res.coverage_50,
                    "error": res.pinball,
                    "used": res.method == backtest.best,
                }
                for res in backtest.results
            ],
        }

    weights = get_scoring()["weights"]
    return clean(
        {
            "stats": [s for s in stats if s["value"] is not None],
            "multiples": multiples,
            "peers": peers,
            "dcf": dcf,
            "score": {
                "overall": a.overall,
                "parts": [
                    {"id": k, "name": VITAL_META[k][0], "score": a.scores[k], "weight": weights[k]} for k in VITAL_META
                ],
                "rules": a.verdict.rules,
                "verdict_labels": VERDICT_LABELS,
            },
            "forecast_test": forecast_test,
            "validation": model_validation(),
            "computed_at": a.computed_at,
            "data_source": get_provider().name,
        }
    )


# --------------------------------------------------------------------- compare
def compare(analyses: list[Analysis]) -> dict[str, Any]:
    cols = []
    for a in analyses:
        cols.append(
            {
                "ticker": a.ticker,
                "name": a.name,
                "price": a.price,
                "verdict": {
                    "state": a.verdict.state,
                    "label": a.verdict.label,
                    "tone": a.verdict.tone,
                    "score": round(a.overall) if a.overall is not None else None,
                },
                "vitals": {
                    k: ({"status": st.word, "tone": st.tone, "level": st.level} if (st := a.statuses[k]) else None)
                    for k in VITAL_META
                },
                "return_1y": a.track.returns.get("1Y"),
                "volatility": a.risk.vol_annual,
            }
        )
    # Overlay: everyone starts at $1,000 on the first day they all have a price, up to a year back.
    start = max(max(a.prices.index[0] for a in analyses), analyses[0].prices.index[-1] - pd.DateOffset(years=1))
    overlay = []
    for a in analyses:
        s = a.prices["adj_close"].loc[start:]
        overlay.append(
            {
                "ticker": a.ticker,
                "name": a.name,
                "points": _pts(s / float(s.iloc[0]) * 1000, 160),
                "end": float(s.iloc[-1] / s.iloc[0] * 1000),
            }
        )
    best = max(overlay, key=lambda o: o["end"])

    takeaway = _compare_takeaway(analyses)
    return clean(
        {
            "stocks": cols,
            "rows": [{"id": k, "name": VITAL_META[k][0]} for k in VITAL_META],
            "overlay": {
                "series": overlay,
                "headline": f"$1,000 in each, one year ago: {best['name']} came out ahead at {fmt.money(best['end'], cents=False)}.",
            },
            "scatter": {
                "points": [
                    {"label": a.ticker, "x": a.risk.vol_annual, "y": a.track.returns.get("1Y")}
                    for a in analyses
                    if a.risk.vol_annual is not None and a.track.returns.get("1Y") is not None
                ],
                "caption": "Top-left is the sweet spot: higher return, less bumpy.",
            },
            "takeaway": takeaway,
        }
    )


def _compare_takeaway(analyses: list[Analysis]) -> str:
    """One sentence naming who leads on price and who leads on another vital sign."""

    def leader(key: str) -> Analysis | None:
        have = [a for a in analyses if a.scores.get(key) is not None]
        if len(have) < 2:
            return None
        ranked = sorted(have, key=lambda a: a.scores[key], reverse=True)  # type: ignore[arg-type, return-value]
        return ranked[0] if ranked[0].scores[key] - ranked[1].scores[key] >= 5 else None  # type: ignore[operator]

    phrases = {
        "price_tag": "looks cheaper",
        "momentum": "has stronger momentum",
        "business_health": "has the healthier business",
        "track_record": "has the better track record",
        "bumpiness": "is the calmer ride",
    }
    parts: list[str] = []
    used: set[str] = set()
    for key in ("price_tag", "momentum", "business_health", "track_record", "bumpiness"):
        lead = leader(key)
        if lead is None or len(parts) >= 2:
            continue
        if lead.ticker in used and len(analyses) > 1 and len(parts) == 1:
            continue  # prefer to say something about a different stock
        parts.append(f"{lead.name} {phrases[key]}")
        used.add(lead.ticker)
    if not parts:
        return "These stocks look similar on every vital sign."
    return ", ".join(parts) + "."
