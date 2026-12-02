"""Run every model for one stock and hold the results together.

`get_analysis(ticker)` is the single entry point used by all API routes. The
result is cached, so the page's separate requests (summary, charts, forecast,
details) share one computation.
"""

from __future__ import annotations

import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from ..analytics import forecast as fc
from ..analytics import score as sc
from ..analytics.health import Health, analyze_health
from ..analytics.momentum import Momentum, PriceZone, analyze_momentum, good_price_zone
from ..analytics.risk import Risk, analyze_risk
from ..analytics.track_record import TrackRecord, analyze_track_record
from ..analytics.valuation import (
    PeerSnapshot,
    Valuation,
    analyze_valuation,
    blume_beta,
    label_from_premium,
    score_from_premium,
    trailing,
)
from ..cache import get_cache
from ..config import get_scoring, get_settings
from ..language import templates as tpl
from ..providers import get_provider
from ..providers.base import Calendar, Fundamentals, Profile, Quote, TickerNotFound

log = logging.getLogger(__name__)

_TICKER = re.compile(r"^[A-Z][A-Z0-9.\-]{0,9}$")
_COMPANIES: dict[str, dict[str, str]] = json.loads(
    (Path(__file__).resolve().parent.parent / "data" / "companies.json").read_text()
)
_SUFFIXES = re.compile(
    r",?\s+(incorporated|inc\.?|corporation|corp\.?|company|co\.?|ltd\.?|limited|plc|holdings?|"
    r"group|n\.v\.|s\.a\.|se|ag|class [a-c]|common stock)\s*$",
    re.IGNORECASE,
)
DEFAULT_RISK_FREE = 0.043


def normalize_ticker(raw: str) -> str:
    ticker = raw.strip().upper()
    if not _TICKER.match(ticker):
        raise TickerNotFound(raw)
    return ticker


def short_name(ticker: str, full_name: str) -> str:
    """'NVIDIA Corporation' -> 'NVIDIA'. Curated names win."""
    if ticker in _COMPANIES:
        return _COMPANIES[ticker]["name"]
    name = full_name
    for _ in range(3):
        name = _SUFFIXES.sub("", name).strip().rstrip(",")
    return name or full_name


def plain_description(profile: Profile) -> str | None:
    """One plain sentence on what the company does. Never invented: curated or from its industry."""
    if profile.ticker in _COMPANIES:
        return _COMPANIES[profile.ticker]["does"]
    if profile.kind == "ETF":
        return "A fund that holds many investments in one package."
    if profile.industry:
        return f"A company in the {profile.industry.lower().replace(' - ', ' ')} business."
    return None


def fill_missing_ratios(f: Fundamentals, quote: Quote) -> None:
    """Work out headline ratios from the statements when the vendor did not supply them."""
    if f.trailing_eps is None:
        f.trailing_eps = trailing(f, "eps_diluted")
    if f.trailing_pe is None and f.trailing_eps and f.trailing_eps > 0:
        f.trailing_pe = quote.price / f.trailing_eps
    revenue = trailing(f, "revenue")
    if f.price_to_sales is None and revenue and revenue > 0 and quote.market_cap:
        f.price_to_sales = quote.market_cap / revenue
    latest = next((p for p in reversed(f.annual) if p.revenue), None)
    if latest is not None and latest.revenue:
        if f.operating_margin is None and latest.operating_income is not None:
            f.operating_margin = latest.operating_income / latest.revenue
        if f.gross_margin is None and latest.gross_profit is not None:
            f.gross_margin = latest.gross_profit / latest.revenue


@dataclass
class VitalStatus:
    word: str
    level: int  # 1 (worst) to 4 (best)
    tone: str


@dataclass
class Analysis:
    ticker: str
    name: str
    description: str | None
    profile: Profile
    quote: Quote
    fundamentals: Fundamentals
    calendar: Calendar
    prices: pd.DataFrame
    bench: pd.DataFrame
    risk_free: float
    track: TrackRecord
    valuation: Valuation | None
    momentum: Momentum
    health: Health | None
    risk: Risk
    zone: PriceZone | None
    peers: list[PeerSnapshot]
    scores: dict[str, float | None]
    statuses: dict[str, VitalStatus | None]
    sentences: dict[str, tpl.Sentence]
    overall: float | None
    verdict: sc.Verdict
    headline: tpl.Sentence
    reasons: list[dict[str, Any]]
    drift: float
    computed_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    @property
    def is_fund(self) -> bool:
        return self.profile.kind == "ETF"

    @property
    def degraded(self) -> bool:
        """The data source only partly answered, so some checks are missing or rougher than usual."""
        return self.profile.partial or (self.fundamentals.partial and not self.is_fund)

    @property
    def price(self) -> float:
        return self.quote.price

    @property
    def today(self) -> date:
        return self.prices.index[-1].date()


def _safe(label: str, fn: Any, default: Any) -> Any:
    try:
        return fn()
    except TickerNotFound:
        raise
    except Exception as exc:
        log.warning("%s unavailable: %s", label, exc)
        return default


def _peer_snapshots(ticker: str) -> list[PeerSnapshot]:
    """Up to five comparable companies: same industry first, large sector names as a top-up."""
    provider = get_provider()
    symbols = _safe("peers", lambda: provider.get_peers(ticker, 10), [])
    if not symbols:
        return []
    own = _safe("profile", lambda: provider.get_profile(ticker), None)
    own_cap = _safe("quote", lambda: provider.get_quote(ticker).market_cap, None)

    def one(sym: str) -> tuple[PeerSnapshot, bool] | None:
        try:
            f = provider.get_fundamentals(sym)
            prof = provider.get_profile(sym)
            quote = provider.get_quote(sym)
        except Exception as exc:
            log.info("peer %s skipped: %s", sym, exc)
            return None
        if prof.financial_currency and prof.financial_currency != prof.currency:
            return None  # reports in another currency: its ratios would not be comparable
        snap = PeerSnapshot(
            ticker=sym,
            name=short_name(sym, prof.name),
            trailing_pe=f.trailing_pe,
            forward_pe=f.forward_pe,
            ev_ebitda=f.ev_ebitda,
            price_to_sales=f.price_to_sales,
            revenue_growth=f.revenue_growth,
            operating_margin=f.operating_margin,
            market_cap=quote.market_cap,
        )
        return snap, bool(own and prof.industry and prof.industry == own.industry)

    with ThreadPoolExecutor(max_workers=8) as pool:
        found = [r for r in pool.map(one, symbols) if r is not None]

    def big_enough(p: PeerSnapshot, share: float) -> bool:
        return not own_cap or bool(p.market_cap and p.market_cap >= share * own_cap)

    # A company a tiny fraction of the size is not a useful yardstick.
    peers = [p for p, same in found if same and big_enough(p, 0.01)]
    if len(peers) < 3:
        peers += [p for p, same in found if not same and big_enough(p, 0.05)]
    if len(peers) < 3:
        peers = [p for p, _ in found]
    return peers[:5]


def build_analysis(raw_ticker: str) -> Analysis:
    ticker = normalize_ticker(raw_ticker)
    provider, settings, cfg = get_provider(), get_settings(), get_scoring()
    bench_ticker = settings.benchmark_ticker
    years = settings.price_history_years

    with ThreadPoolExecutor(max_workers=6) as pool:
        f_prices = pool.submit(provider.get_prices, ticker, years)
        f_bench = pool.submit(provider.get_prices, bench_ticker, years)
        f_profile = pool.submit(provider.get_profile, ticker)
        f_rf = pool.submit(lambda: _safe("risk-free rate", provider.get_risk_free_rate, DEFAULT_RISK_FREE))
        f_peers = pool.submit(_peer_snapshots, ticker)
        profile = f_profile.result()
        prices = f_prices.result()
        bench = f_bench.result()
        risk_free = f_rf.result()
        quote = provider.get_quote(ticker)
        is_fund = profile.kind == "ETF"
        fundamentals, calendar = Fundamentals(), Calendar()
        if not is_fund:  # funds have no company accounts or earnings dates
            fundamentals = _safe("fundamentals", lambda: provider.get_fundamentals(ticker), Fundamentals())
            calendar = _safe("calendar", lambda: provider.get_calendar(ticker), Calendar())
        peers = f_peers.result() if not is_fund else []

    if len(prices) < 30:
        raise TickerNotFound(ticker)
    close, adj = prices["close"], prices["adj_close"]
    bench_adj = bench["adj_close"]

    track = analyze_track_record(adj, bench_adj)
    momentum = analyze_momentum(close)
    risk = analyze_risk(adj, bench_adj, {**cfg["bumpiness"], "shock_cap": cfg["forecast"]["shock_cap"]})
    if fundamentals.beta is None and risk.beta is not None:
        fundamentals.beta = risk.beta
    if not is_fund:
        fill_missing_ratios(fundamentals, quote)

    valuation: Valuation | None = None
    health: Health | None = None
    if not is_fund:
        shares = quote.shares_outstanding or (quote.market_cap / quote.price if quote.market_cap else None)
        foreign = bool(profile.financial_currency and profile.financial_currency != profile.currency)
        # A company that reports in another currency cannot be valued from its raw
        # statements against a dollar share price, so only ready-made ratios are used.
        basis = (
            replace(fundamentals, annual=[], quarterly=[], total_debt=None, total_cash=None)
            if foreign
            else fundamentals
        )
        valuation = analyze_valuation(
            quote.price,
            close,
            basis,
            peers,
            risk_free,
            quote.market_cap,
            shares,
            profile.sector,
            cfg["valuation"],
        )
        if foreign:
            valuation.dcf_skipped = "currency"
        elif profile.partial and valuation.dcf is not None:
            # Without the company's sector we cannot tell a bank from a factory, and
            # the cash-flow estimate is wrong for banks. Better to leave it out.
            valuation = replace(
                valuation,
                dcf=None,
                dcf_inputs=None,
                dcf_premium=None,
                sensitivity=None,
                fair_value_low=None,
                fair_value_high=None,
                dcf_skipped="partial_data",
            )
            valuation.premium = valuation.relative_premium
            valuation.label = label_from_premium(valuation.premium, cfg["valuation"])
            valuation.score = score_from_premium(valuation.premium)
        health = analyze_health(fundamentals)

    fair = valuation.dcf.fair_value if valuation and valuation.dcf else None
    zone = good_price_zone(close, fair)

    scores: dict[str, float | None] = {
        "track_record": track.score,
        "price_tag": valuation.score if valuation else None,
        "momentum": momentum.score,
        "business_health": health.score if health else None,
        "bumpiness": risk.score,
    }
    thresholds = cfg["status_thresholds"]

    def generic(key: str) -> VitalStatus | None:
        st = sc.status_for(scores[key], thresholds)
        return VitalStatus(st[0], st[1], sc.STATUS_TONES[st[1]]) if st else None

    def named(word: str | None, levels: dict[str, int]) -> VitalStatus | None:
        if word is None:
            return None
        return VitalStatus(word, levels[word], sc.STATUS_TONES[levels[word]])

    statuses: dict[str, VitalStatus | None] = {
        "track_record": generic("track_record"),
        "price_tag": named(valuation.label if valuation else None, sc.PRICE_LEVELS),
        "momentum": generic("momentum"),
        "business_health": generic("business_health"),
        "bumpiness": named(risk.level, sc.BUMPINESS_LEVELS),
    }

    fund_note = tpl.Sentence("Funds hold many companies, so this check does not apply.")
    sentences = {
        "track_record": tpl.track_record_sentence(track),
        "price_tag": tpl.price_tag_sentence(valuation) if valuation else fund_note,
        "momentum": tpl.momentum_sentence(momentum),
        "business_health": tpl.health_sentence(health) if health else fund_note,
        "bumpiness": tpl.bumpiness_sentence(risk),
    }

    overall = sc.plainly_score(scores, cfg["weights"])

    def level(key: str) -> int | None:
        st = statuses[key]
        return st.level if st else None

    verdict = sc.decide_verdict(
        sc.VerdictInputs(
            score=overall,
            price_label=valuation.label if valuation else ("Fair" if is_fund else None),
            health_level=level("business_health") if not is_fund else 3,
            momentum_level=level("momentum"),
            bumpiness_level=level("bumpiness"),
            rsi=momentum.rsi,
            in_zone=bool(zone and zone.in_zone),
            partial_data=profile.partial or (fundamentals.partial and not is_fund),
        ),
        cfg["verdict_thresholds"],
    )

    name = short_name(ticker, profile.name)
    levels = {k: (st.level if st else None) for k, st in statuses.items()}
    headline = tpl.headline(
        name, verdict.state, track.returns.get("1Y"), valuation.label if valuation else None, levels
    )
    if is_fund and verdict.state:
        year, _ = tpl._year_clause(track.returns.get("1Y"))
        headline = tpl.Sentence(
            f"{name} {year}. Because it holds many companies, we judge it on its track record, trend and bumpiness only.",
            ["return_1y", "verdict"],
        )
    reasons = tpl.pick_reasons(sentences, scores, cfg["weights"])

    beta_for_drift = blume_beta(fundamentals.beta) if fundamentals.beta and 0 < fundamentals.beta < 5 else 1.0
    drift = fc.expected_drift(
        risk_free,
        beta_for_drift,
        cfg["valuation"]["equity_risk_premium"],
        cfg["forecast"]["drift_floor"],
        cfg["forecast"]["drift_cap"],
    )

    return Analysis(
        ticker=ticker,
        name=name,
        description=plain_description(profile),
        profile=profile,
        quote=quote,
        fundamentals=fundamentals,
        calendar=calendar,
        prices=prices,
        bench=bench,
        risk_free=risk_free,
        track=track,
        valuation=valuation,
        momentum=momentum,
        health=health,
        risk=risk,
        zone=zone,
        peers=peers,
        scores=scores,
        statuses=statuses,
        sentences=sentences,
        overall=overall,
        verdict=verdict,
        headline=headline,
        reasons=reasons,
        drift=drift,
    )


DEGRADED_TTL_SECONDS = 120


def get_analysis(raw_ticker: str) -> Analysis:
    ticker = normalize_ticker(raw_ticker)
    cache, key = get_cache(), f"analysis:{ticker}"
    hit = cache.get(key)
    if hit is not None:
        return hit
    analysis = build_analysis(ticker)
    # A result built on partial data is kept only briefly, so it heals quickly.
    cache.set(key, analysis, DEGRADED_TTL_SECONDS if analysis.degraded else get_settings().ttl_analysis_seconds)
    return analysis


def get_forecast_backtest(a: Analysis) -> fc.ForecastBacktest | None:
    """Walk-forward test of the forecast methods for this stock (cached for a day)."""
    ttl = get_settings().ttl_fundamentals_seconds
    return get_cache().get_or_set(
        f"forecast_backtest:{a.ticker}",
        ttl,
        lambda: fc.backtest_methods(
            a.prices["adj_close"],
            a.drift,
            21,
            max_windows=96,
            asymmetric=True,
            shock_cap=get_scoring()["forecast"]["shock_cap"],
        ),
    )


def get_forecast(a: Analysis, horizon: str) -> tuple[fc.Forecast | None, fc.ForecastBacktest | None]:
    days = fc.HORIZON_DAYS[horizon]
    cfg = get_scoring()["forecast"]
    backtest = get_forecast_backtest(a)
    fit = a.risk.garch
    method = backtest.best if backtest else ("fhs" if fit is not None else "gbm")

    def run() -> fc.Forecast | None:
        return fc.run_forecast(
            a.prices["close"],
            fit,
            days,
            a.drift,
            method=method,
            paths=int(cfg["paths"]),
            sample_paths=int(cfg["sample_paths"]),
            block=int(cfg["bootstrap_block_days"]),
        )

    ttl = get_settings().ttl_analysis_seconds
    forecast = get_cache().get_or_set(f"forecast:{a.ticker}:{horizon}:{a.today}", ttl, run)
    return forecast, backtest
