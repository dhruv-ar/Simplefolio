"""Yahoo Finance via the `yfinance` package. Free, no key, meant for development."""

from __future__ import annotations

import logging
import math
import threading
import time
from datetime import UTC, date, datetime
from typing import Any

import pandas as pd

from .base import (
    Calendar,
    DataProvider,
    Fundamentals,
    NewsItem,
    Period,
    Profile,
    ProviderError,
    Quote,
    SearchHit,
    TickerNotFound,
)

log = logging.getLogger(__name__)

# Yahoo statement row names, in order of preference, for each Period field.
_INCOME_ROWS: dict[str, tuple[str, ...]] = {
    "revenue": ("Total Revenue", "Operating Revenue"),
    "gross_profit": ("Gross Profit",),
    "operating_income": ("Operating Income", "Total Operating Income As Reported"),
    "net_income": ("Net Income", "Net Income Common Stockholders"),
    "eps_diluted": ("Diluted EPS", "Basic EPS"),
    "ebitda": ("EBITDA", "Normalized EBITDA"),
    "interest_expense": ("Interest Expense", "Interest Expense Non Operating"),
    "shares_diluted": ("Diluted Average Shares", "Basic Average Shares"),
}
_BALANCE_ROWS: dict[str, tuple[str, ...]] = {
    "total_debt": ("Total Debt",),
    "cash": (
        "Cash Cash Equivalents And Short Term Investments",
        "Cash And Cash Equivalents",
    ),
    "equity": ("Stockholders Equity", "Common Stock Equity"),
    "total_assets": ("Total Assets",),
    "current_assets": ("Current Assets",),
    "current_liabilities": ("Current Liabilities",),
}
_CASHFLOW_ROWS: dict[str, tuple[str, ...]] = {
    "operating_cash_flow": ("Operating Cash Flow",),
    "capex": ("Capital Expenditure",),
    "free_cash_flow": ("Free Cash Flow",),
}


def _num(value: Any) -> float | None:
    """Convert to float, mapping NaN, None and junk to None."""
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def _to_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return pd.Timestamp(value).date()
    except Exception:
        return None


def _pick(frame: pd.DataFrame | None, column: Any, names: tuple[str, ...]) -> float | None:
    if frame is None or frame.empty:
        return None
    for name in names:
        if name in frame.index:
            value = _num(frame.at[name, column])
            if value is not None:
                return value
    return None


def statements_to_periods(
    income: pd.DataFrame | None,
    balance: pd.DataFrame | None,
    cashflow: pd.DataFrame | None,
) -> list[Period]:
    """Merge Yahoo's three statement tables into `Period` rows, oldest first."""
    columns: set[Any] = set()
    for frame in (income, balance, cashflow):
        if frame is not None and not frame.empty:
            columns.update(frame.columns)
    periods: list[Period] = []
    for col in sorted(columns):
        end = _to_date(col)
        if end is None:
            continue
        p = Period(end=end)
        for attr, names in _INCOME_ROWS.items():
            if income is not None and col in income.columns:
                setattr(p, attr, _pick(income, col, names))
        for attr, names in _BALANCE_ROWS.items():
            if balance is not None and col in balance.columns:
                setattr(p, attr, _pick(balance, col, names))
        for attr, names in _CASHFLOW_ROWS.items():
            if cashflow is not None and col in cashflow.columns:
                setattr(p, attr, _pick(cashflow, col, names))
        if p.free_cash_flow is None and p.operating_cash_flow is not None and p.capex is not None:
            p.free_cash_flow = p.operating_cash_flow + p.capex
        if p.interest_expense is not None:
            p.interest_expense = abs(p.interest_expense)
        # Yahoo pads the oldest column with NaN; drop rows that carry nothing.
        if any(v is not None for k, v in vars(p).items() if k != "end"):
            periods.append(p)
    return periods


class YFinanceProvider(DataProvider):
    name = "yfinance"

    def __init__(self) -> None:
        import yfinance as yf

        self._yf = yf
        self._tickers: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()
        self._info_locks: dict[str, threading.Lock] = {}

    # -- helpers -----------------------------------------------------------
    def _ticker(self, ticker: str) -> Any:
        """One `yf.Ticker` per symbol for a few minutes, so `.info` is fetched once, not per call."""
        key = ticker.upper()
        now = time.monotonic()
        with self._lock:
            hit = self._tickers.get(key)
            if hit and now - hit[0] < 300:
                return hit[1]
            obj = self._yf.Ticker(key)
            self._tickers[key] = (now, obj)
            if len(self._tickers) > 200:
                oldest = min(self._tickers, key=lambda k: self._tickers[k][0])
                del self._tickers[oldest]
            return obj

    def _info(self, ticker: str) -> dict[str, Any]:
        """Yahoo's company-details record, or {} when Yahoo will not serve it.

        This endpoint needs a session token that Yahoo rate-limits hard on cloud
        servers. Prices, statements, news and search use other endpoints, so the
        callers below fall back to those instead of failing.
        """
        tk = self._ticker(ticker)
        with self._lock:
            info_lock = self._info_locks.setdefault(ticker.upper(), threading.Lock())
        try:
            with info_lock:  # yfinance is not safe when two threads load the same .info at once
                info = tk.info or {}
        except Exception as exc:
            log.warning("Yahoo details unavailable for %s: %s", ticker, exc)
            return {}
        if info.get("regularMarketPrice") is None and info.get("currentPrice") is None:
            return {}
        return info

    def _meta(self, ticker: str) -> dict[str, Any]:
        """Name, exchange and last price from the price-chart endpoint. Raises if the ticker is unknown."""
        tk = self._ticker(ticker)
        try:
            meta = tk.history_metadata or {}
            if not meta:
                tk.history(period="5d")
                meta = tk.history_metadata or {}
        except Exception as exc:
            raise ProviderError(f"Yahoo Finance did not answer for {ticker}: {exc}") from exc
        if _num(meta.get("regularMarketPrice")) is None:
            raise TickerNotFound(ticker)
        return meta

    # -- interface ---------------------------------------------------------
    def search(self, query: str, limit: int = 8) -> list[SearchHit]:
        try:
            result = self._yf.Search(query, max_results=limit * 2, news_count=0)
            quotes = result.quotes or []
        except Exception as exc:
            raise ProviderError(f"Search failed: {exc}") from exc
        hits: list[SearchHit] = []
        for q in quotes:
            kind = q.get("quoteType")
            symbol = q.get("symbol") or ""
            if kind not in ("EQUITY", "ETF") or not symbol or "." in symbol or "=" in symbol:
                continue  # US-listed stocks and funds only
            hits.append(
                SearchHit(
                    ticker=symbol,
                    name=q.get("longname") or q.get("shortname") or symbol,
                    exchange=q.get("exchDisp") or "",
                    kind="Fund" if kind == "ETF" else "Stock",
                )
            )
            if len(hits) >= limit:
                break
        return hits

    def get_prices(self, ticker: str, years: int = 10) -> pd.DataFrame:
        try:
            raw = self._ticker(ticker).history(period=f"{years}y", interval="1d", auto_adjust=False)
        except Exception as exc:
            raise ProviderError(f"Price history failed for {ticker}: {exc}") from exc
        if raw is None or raw.empty:
            raise TickerNotFound(ticker)
        frame = pd.DataFrame(
            {
                "open": raw["Open"],
                "high": raw["High"],
                "low": raw["Low"],
                "close": raw["Close"],
                "adj_close": raw["Adj Close"] if "Adj Close" in raw else raw["Close"],
                "volume": raw["Volume"],
            }
        )
        frame.index = pd.DatetimeIndex(pd.to_datetime(raw.index).tz_localize(None)).normalize()
        frame.index.name = "date"
        return frame.dropna(subset=["close"]).sort_index()

    def get_profile(self, ticker: str) -> Profile:
        info = self._info(ticker)
        if not info:
            meta = self._meta(ticker)
            return Profile(
                ticker=ticker.upper(),
                name=meta.get("longName") or meta.get("shortName") or ticker.upper(),
                exchange=meta.get("fullExchangeName") or meta.get("exchangeName"),
                currency=meta.get("currency") or "USD",
                kind=meta.get("instrumentType") or "EQUITY",
                partial=True,
            )
        return Profile(
            ticker=ticker.upper(),
            name=info.get("longName") or info.get("shortName") or ticker.upper(),
            sector=info.get("sector"),
            industry=info.get("industry"),
            industry_key=info.get("industryKey"),
            summary=info.get("longBusinessSummary"),
            website=info.get("website"),
            exchange=info.get("fullExchangeName") or info.get("exchange"),
            currency=info.get("currency") or "USD",
            financial_currency=info.get("financialCurrency"),
            country=info.get("country"),
            kind=info.get("quoteType") or "EQUITY",
        )

    def get_quote(self, ticker: str) -> Quote:
        info = self._info(ticker)
        if not info:
            meta = self._meta(ticker)
            fast: Any = None
            try:
                fast = self._ticker(ticker).fast_info
            except Exception as exc:
                log.info("%s fast quote unavailable: %s", ticker, exc)

            def quick(name: str) -> float | None:
                try:
                    return _num(getattr(fast, name)) if fast is not None else None
                except Exception:
                    return None

            stamp = meta.get("regularMarketTime")
            return Quote(
                price=quick("last_price") or float(meta["regularMarketPrice"]),
                previous_close=quick("previous_close") or _num(meta.get("chartPreviousClose")),
                as_of=datetime.fromtimestamp(stamp, tz=UTC) if isinstance(stamp, (int, float)) else None,
                market_cap=quick("market_cap"),
                shares_outstanding=quick("shares"),
            )
        price = _num(info.get("regularMarketPrice")) or _num(info.get("currentPrice"))
        if price is None:
            raise TickerNotFound(ticker)
        stamp = info.get("regularMarketTime")
        return Quote(
            price=price,
            previous_close=_num(info.get("regularMarketPreviousClose")) or _num(info.get("previousClose")),
            as_of=datetime.fromtimestamp(stamp, tz=UTC) if isinstance(stamp, (int, float)) else None,
            market_cap=_num(info.get("marketCap")),
            shares_outstanding=_num(info.get("sharesOutstanding")),
        )

    def get_fundamentals(self, ticker: str) -> Fundamentals:
        info = self._info(ticker)
        tk = self._ticker(ticker)

        def frame(name: str) -> pd.DataFrame | None:
            try:
                return getattr(tk, name)
            except Exception as exc:
                log.warning("%s.%s unavailable: %s", ticker, name, exc)
                return None

        annual = statements_to_periods(frame("income_stmt"), frame("balance_sheet"), frame("cashflow"))
        quarterly = statements_to_periods(
            frame("quarterly_income_stmt"),
            frame("quarterly_balance_sheet"),
            frame("quarterly_cashflow"),
        )

        def estimate_growth(attr: str, column: str, rows: tuple[str, ...]) -> float | None:
            """Mean of the analysts' growth figures for the given estimate rows."""
            try:
                table = getattr(tk, attr)
            except Exception as exc:
                log.info("%s %s unavailable: %s", ticker, attr, exc)
                return None
            if table is None or table.empty or column not in table:
                return None
            values = [_num(table.at[r, column]) for r in rows if r in table.index]
            values = [v for v in values if v is not None]
            return sum(values) / len(values) if values else None

        eps_growth = estimate_growth("earnings_estimate", "growth", ("0y", "+1y"))
        revenue_growth_est = estimate_growth("revenue_estimate", "growth", ("0y", "+1y"))
        long_term = estimate_growth("growth_estimates", "stockTrend", ("LTG",))

        div_yield = _num(info.get("dividendYield"))
        return Fundamentals(
            partial=not info,
            annual=annual,
            quarterly=quarterly,
            trailing_pe=_num(info.get("trailingPE")),
            forward_pe=_num(info.get("forwardPE")),
            ev_ebitda=_num(info.get("enterpriseToEbitda")),
            price_to_sales=_num(info.get("priceToSalesTrailing12Months")),
            beta=_num(info.get("beta")),
            trailing_eps=_num(info.get("trailingEps")),
            forward_eps=_num(info.get("forwardEps")),
            analyst_eps_growth=eps_growth,
            analyst_revenue_growth=revenue_growth_est,
            analyst_long_term_growth=long_term,
            revenue_growth=_num(info.get("revenueGrowth")),
            earnings_growth=_num(info.get("earningsGrowth")),
            gross_margin=_num(info.get("grossMargins")),
            operating_margin=_num(info.get("operatingMargins")),
            profit_margin=_num(info.get("profitMargins")),
            target_low=_num(info.get("targetLowPrice")),
            target_mean=_num(info.get("targetMeanPrice")),
            target_high=_num(info.get("targetHighPrice")),
            analyst_count=int(n) if (n := _num(info.get("numberOfAnalystOpinions"))) else None,
            # Yahoo reports dividend yield in percent (0.64 means 0.64%).
            dividend_yield=div_yield / 100 if div_yield is not None else None,
            dividend_rate=_num(info.get("dividendRate")),
            total_cash=_num(info.get("totalCash")),
            total_debt=_num(info.get("totalDebt")),
            free_cash_flow_ttm=_num(info.get("freeCashflow")),
            enterprise_value=_num(info.get("enterpriseValue")),
        )

    def get_calendar(self, ticker: str) -> Calendar:
        tk = self._ticker(ticker)
        cal = Calendar()
        today = date.today()
        try:
            raw = tk.calendar or {}
        except Exception as exc:
            log.info("%s calendar unavailable: %s", ticker, exc)
            raw = {}
        cal.ex_dividend = _to_date(raw.get("Ex-Dividend Date"))
        cal.dividend_pay = _to_date(raw.get("Dividend Date"))
        upcoming = [d for d in (_to_date(x) for x in raw.get("Earnings Date") or []) if d]
        try:
            dates = tk.earnings_dates
            if dates is not None and not dates.empty:
                all_dates = sorted({_to_date(ts) for ts in dates.index} - {None})
                cal.past_earnings = [d for d in all_dates if d <= today]
                upcoming += [d for d in all_dates if d > today]
        except Exception as exc:
            log.info("%s earnings dates unavailable: %s", ticker, exc)
        future = sorted(d for d in upcoming if d >= today)
        cal.next_earnings = future[0] if future else None
        return cal

    def get_news(self, ticker: str, limit: int = 12) -> list[NewsItem]:
        try:
            raw = self._ticker(ticker).news or []
        except Exception as exc:
            raise ProviderError(f"News failed for {ticker}: {exc}") from exc
        items: list[NewsItem] = []
        for entry in raw:
            content = entry.get("content") or entry
            title = content.get("title")
            url = (content.get("canonicalUrl") or {}).get("url") or (content.get("clickThroughUrl") or {}).get("url")
            stamp = content.get("pubDate") or content.get("displayTime")
            if not title or not url or not stamp:
                continue
            try:
                published = pd.Timestamp(stamp).to_pydatetime()
            except Exception:
                continue
            items.append(
                NewsItem(
                    title=title.strip(),
                    url=url,
                    source=(content.get("provider") or {}).get("displayName") or "Yahoo Finance",
                    published_at=published,
                    summary=(content.get("summary") or content.get("description") or None),
                )
            )
            if len(items) >= limit:
                break
        return items

    def get_peers(self, ticker: str, limit: int = 5) -> list[str]:
        """Largest companies in the same industry, topped up from the wider sector."""
        info = self._info(ticker)
        symbols: list[str] = []
        for cls, key in ((self._yf.Industry, info.get("industryKey")), (self._yf.Sector, info.get("sectorKey"))):
            if not key or len(symbols) >= limit:
                continue
            try:
                top = cls(key).top_companies
            except Exception as exc:
                log.info("%s peers from %s unavailable: %s", ticker, key, exc)
                continue
            if top is None or top.empty:
                continue
            for sym in top.index:
                if isinstance(sym, str) and sym.upper() != ticker.upper() and "." not in sym and sym not in symbols:
                    symbols.append(sym)
        return symbols[:limit]

    def get_risk_free_rate(self) -> float:
        try:
            hist = self._yf.Ticker("^TNX").history(period="5d")
            rate = float(hist["Close"].dropna().iloc[-1]) / 100
        except Exception as exc:
            raise ProviderError(f"Treasury yield unavailable: {exc}") from exc
        if not 0 < rate < 0.2:
            raise ProviderError(f"Implausible Treasury yield: {rate}")
        return rate
