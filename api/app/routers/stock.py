"""Routes for one stock, search, compare and the watchlist."""

from __future__ import annotations

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query

from ..providers import get_provider
from ..providers.base import ProviderError, TickerNotFound
from ..services import payloads
from ..services.analysis import Analysis, get_analysis

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

POPULAR = ["NVDA", "AAPL", "TSLA", "MSFT", "AMZN"]
_COMPANIES: dict[str, dict[str, str]] = json.loads(
    (Path(__file__).resolve().parent.parent / "data" / "companies.json").read_text()
)


def _load(ticker: str) -> Analysis:
    """Fetch the analysis, turning data problems into friendly HTTP errors."""
    try:
        return get_analysis(ticker)
    except TickerNotFound:
        raise HTTPException(404, f'We could not find a stock called "{ticker.upper()[:12]}".') from None
    except ProviderError as exc:
        log.warning("provider error for %s: %s", ticker, exc)
        raise HTTPException(
            503, "Our market data source is not answering right now. Please try again in a minute."
        ) from None


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "provider": get_provider().name}


@router.get("/popular")
def popular() -> dict[str, Any]:
    return {"tickers": [{"ticker": t, "name": _COMPANIES[t]["name"]} for t in POPULAR]}


@router.get("/search")
def search(q: str = Query("", max_length=60)) -> dict[str, Any]:
    query = q.strip()
    if not query:
        return {"results": []}
    local = [
        {"ticker": t, "name": c["name"], "exchange": "", "kind": "Stock"}
        for t, c in _COMPANIES.items()
        if t.lower().startswith(query.lower()) or c["name"].lower().startswith(query.lower())
    ]
    try:
        hits = get_provider().search(query, 8)
        remote = [{"ticker": h.ticker, "name": h.name, "exchange": h.exchange, "kind": h.kind} for h in hits]
    except ProviderError as exc:
        log.warning("search failed: %s", exc)
        remote = []
    seen: set[str] = set()
    results = []
    for item in remote + local:  # the provider's ranking first, curated names as a safety net
        if item["ticker"] not in seen:
            seen.add(item["ticker"])
            results.append(item)
    exact = [r for r in results if r["ticker"].lower() == query.lower()]
    rest = [r for r in results if r["ticker"].lower() != query.lower()]
    return {"results": (exact + rest)[:8]}


@router.get("/stock/{ticker}/summary")
def stock_summary(ticker: str) -> dict[str, Any]:
    return payloads.summary(_load(ticker))


@router.get("/stock/{ticker}/sections")
def stock_sections(ticker: str) -> dict[str, Any]:
    return payloads.sections(_load(ticker))


@router.get("/stock/{ticker}/price")
def stock_price(ticker: str) -> dict[str, Any]:
    return payloads.price_chart(_load(ticker))


@router.get("/stock/{ticker}/forecast")
def stock_forecast(ticker: str, horizon: Literal["1m", "3m", "1y"] = "3m") -> dict[str, Any]:
    return payloads.forecast(_load(ticker), horizon)


@router.get("/stock/{ticker}/simulate")
def stock_simulate(
    ticker: str,
    amount: float = Query(1000, ge=100, le=10_000),
    mode: Literal["lump", "monthly"] = "lump",
    years: int = Query(2, ge=1, le=10),
) -> dict[str, Any]:
    return payloads.simulate(_load(ticker), amount, mode, years)


@router.get("/stock/{ticker}/news")
def stock_news(ticker: str) -> dict[str, Any]:
    return payloads.news(_load(ticker))


@router.get("/stock/{ticker}/details")
def stock_details(ticker: str) -> dict[str, Any]:
    return payloads.details(_load(ticker))


def _many(raw: str, limit: int) -> list[str]:
    tickers = list(dict.fromkeys(t.strip().upper() for t in raw.split(",") if t.strip()))
    if not tickers:
        raise HTTPException(400, "Add at least one stock.")
    if len(tickers) > limit:
        raise HTTPException(400, f"You can use up to {limit} stocks at a time.")
    return tickers


@router.get("/compare")
def compare(tickers: str = Query(..., max_length=60)) -> dict[str, Any]:
    names = _many(tickers, 3)
    if len(names) < 2:
        raise HTTPException(400, "Pick 2 or 3 stocks to compare.")
    with ThreadPoolExecutor(max_workers=3) as pool:
        analyses = list(pool.map(_load, names))
    return payloads.compare(analyses)


@router.get("/watchlist")
def watchlist(tickers: str = Query(..., max_length=200)) -> dict[str, Any]:
    """Compact rows for saved stocks: price, today's change, sparkline and verdict."""
    names = _many(tickers, 20)

    def row(ticker: str) -> dict[str, Any] | None:
        try:
            s = payloads.summary(get_analysis(ticker))
        except Exception as exc:
            log.info("watchlist row %s failed: %s", ticker, exc)
            return None
        return {
            "ticker": s["ticker"],
            "name": s["name"],
            "price": s["price"],
            "change_pct": s["change_pct"],
            "sparkline": s["sparkline"],
            "verdict": {k: s["verdict"][k] for k in ("state", "label", "tone", "score")},
        }

    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = [r for r in pool.map(row, names) if r is not None]
    return {"rows": rows}
