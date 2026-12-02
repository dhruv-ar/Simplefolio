"""Provider factory. The rest of the app only ever calls `get_provider()`."""

from __future__ import annotations

import logging
from typing import Any

from ..cache import Cache, get_cache
from ..config import Settings, get_settings
from .base import DataProvider, NewsItem

log = logging.getLogger(__name__)
PARTIAL_TTL_SECONDS = 180


class CachedProvider(DataProvider):
    """Wraps a provider so every call is cached with the right time-to-live.

    News can come from a different vendor than prices (`news_source`), because
    the free tiers of the news-sentiment APIs do not include price history.
    """

    def __init__(self, inner: DataProvider, cache: Cache, settings: Settings, news_source: Any = None):
        self.inner = inner
        self.name = inner.name
        self._cache = cache
        self._news = news_source
        s = settings
        self._ttl = {
            "search": s.ttl_search_seconds,
            "get_prices": s.ttl_prices_seconds,
            "get_quote": s.ttl_prices_seconds,
            "get_profile": s.ttl_fundamentals_seconds,
            "get_fundamentals": s.ttl_fundamentals_seconds,
            "get_calendar": s.ttl_fundamentals_seconds,
            "get_peers": s.ttl_fundamentals_seconds,
            "get_risk_free_rate": s.ttl_fundamentals_seconds,
            "get_news": s.ttl_news_seconds,
        }

    def _call(self, method: str, *args: Any) -> Any:
        key = f"{self.name}:{method}:" + ":".join(str(a).upper() for a in args)
        hit = self._cache.get(key)
        if hit is not None:
            return hit
        value = getattr(self.inner, method)(*args)
        # A partial answer (the vendor was rate-limiting) is kept only briefly,
        # so the full answer replaces it as soon as the vendor recovers.
        ttl = PARTIAL_TTL_SECONDS if getattr(value, "partial", False) else self._ttl[method]
        self._cache.set(key, value, ttl)
        return value

    def search(self, query: str, limit: int = 8):
        return self._call("search", query.strip().lower(), limit)

    def get_prices(self, ticker: str, years: int = 10):
        return self._call("get_prices", ticker, years)

    def get_profile(self, ticker: str):
        return self._call("get_profile", ticker)

    def get_quote(self, ticker: str):
        return self._call("get_quote", ticker)

    def get_fundamentals(self, ticker: str):
        return self._call("get_fundamentals", ticker)

    def get_calendar(self, ticker: str):
        return self._call("get_calendar", ticker)

    def get_peers(self, ticker: str, limit: int = 5):
        return self._call("get_peers", ticker, limit)

    def get_risk_free_rate(self) -> float:
        return self._call("get_risk_free_rate")

    def get_news(self, ticker: str, limit: int = 12) -> list[NewsItem]:
        if self._news is None:
            return self._call("get_news", ticker, limit)
        key = f"news:{self._news.name}:{ticker.upper()}:{limit}"

        def fetch() -> list[NewsItem]:
            try:
                items = self._news.get_news(ticker, limit)
                if items:
                    return items
            except Exception as exc:
                log.warning("%s news failed (%s); using %s", self._news.name, exc, self.name)
            return self.inner.get_news(ticker, limit)

        return self._cache.get_or_set(key, self._ttl["get_news"], fetch)


def _build(settings: Settings) -> DataProvider:
    name = settings.data_provider.lower()
    if name == "fmp":
        from .fmp_provider import FMPProvider

        return FMPProvider(settings.fmp_api_key)
    if name == "yfinance":
        from .yfinance_provider import YFinanceProvider

        return YFinanceProvider()
    raise ValueError(f"Unknown DATA_PROVIDER '{settings.data_provider}'. Use 'yfinance' or 'fmp'.")


def _build_news(settings: Settings) -> Any:
    choice = settings.news_provider.lower()
    if choice in ("auto", "alphavantage") and settings.alphavantage_api_key:
        from .news_providers import AlphaVantageNews

        return AlphaVantageNews(settings.alphavantage_api_key)
    if choice in ("auto", "finnhub") and settings.finnhub_api_key:
        from .news_providers import FinnhubNews

        return FinnhubNews(settings.finnhub_api_key)
    return None  # use the main provider's own news


_provider: CachedProvider | None = None


def get_provider() -> CachedProvider:
    global _provider
    if _provider is None:
        settings = get_settings()
        _provider = CachedProvider(_build(settings), get_cache(), settings, _build_news(settings))
    return _provider


def set_provider(provider: DataProvider | None) -> None:
    """Swap the provider (used by tests to run the whole app on fixed data)."""
    global _provider
    if provider is None:
        _provider = None
    else:
        _provider = CachedProvider(provider, get_cache(), get_settings())
