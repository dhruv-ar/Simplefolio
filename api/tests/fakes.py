"""A provider that serves fixed, made-up data so the whole API can be tested offline."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import numpy as np
import pandas as pd

from app.providers.base import (
    Calendar,
    DataProvider,
    Fundamentals,
    NewsItem,
    Period,
    Profile,
    Quote,
    SearchHit,
    TickerNotFound,
)

END = pd.Timestamp("2025-06-30")


def make_prices(seed: int, years: int = 8, drift: float = 0.12, vol: float = 0.25, start: float = 50.0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    idx = pd.bdate_range(END - pd.DateOffset(years=years), END)
    r = rng.normal(drift / 252, vol / np.sqrt(252), len(idx))
    close = start * np.exp(np.cumsum(r))
    return pd.DataFrame(
        {"open": close, "high": close * 1.01, "low": close * 0.99, "close": close, "adj_close": close, "volume": 1e6},
        index=pd.DatetimeIndex(idx, name="date"),
    )


def make_fundamentals(scale: float = 1.0, growth: float = 0.12, margin: float = 0.25) -> Fundamentals:
    annual = []
    for i in range(4):
        rev = 1000.0 * scale * (1 + growth) ** i
        annual.append(
            Period(
                end=date(2021 + i, 12, 31),
                revenue=rev,
                gross_profit=rev * 0.55,
                operating_income=rev * margin,
                net_income=rev * margin * 0.8,
                eps_diluted=rev * margin * 0.8 / 100,
                ebitda=rev * (margin + 0.05),
                interest_expense=5.0,
                operating_cash_flow=rev * margin * 0.95,
                capex=-rev * 0.04,
                free_cash_flow=rev * (margin * 0.95 - 0.04),
                total_debt=200.0,
                cash=500.0,
                equity=1500.0,
                total_assets=3000.0,
                current_assets=1200.0,
                current_liabilities=600.0,
                shares_diluted=100.0,
            )
        )
    return Fundamentals(
        annual=annual,
        trailing_pe=22.0,
        forward_pe=19.0,
        ev_ebitda=15.0,
        price_to_sales=5.0,
        beta=1.1,
        trailing_eps=3.0,
        forward_eps=3.4,
        analyst_eps_growth=0.14,
        analyst_revenue_growth=growth,
        revenue_growth=growth,
        operating_margin=margin,
        gross_margin=0.55,
        target_low=60.0,
        target_mean=95.0,
        target_high=130.0,
        analyst_count=20,
        dividend_yield=0.012,
        dividend_rate=1.0,
        total_cash=500.0,
        total_debt=200.0,
    )


class FakeProvider(DataProvider):
    """ACME (a healthy company), its peers, a newly listed stock, a fund and the benchmark."""

    name = "fake"
    STOCKS = {"ACME": 1, "PEERA": 2, "PEERB": 3, "PEERC": 4, "NEWCO": 5, "SPY": 6, "FUND": 7}

    def __init__(self) -> None:
        self.calls: dict[str, int] = {}
        self._prices = {t: make_prices(seed) for t, seed in self.STOCKS.items()}
        self._prices["NEWCO"] = make_prices(5, years=1).tail(90)

    def _count(self, name: str) -> None:
        self.calls[name] = self.calls.get(name, 0) + 1

    def _check(self, ticker: str) -> str:
        t = ticker.upper()
        if t not in self.STOCKS:
            raise TickerNotFound(ticker)
        return t

    def search(self, query: str, limit: int = 8) -> list[SearchHit]:
        return [SearchHit(t, f"{t.title()} Corporation", "TEST") for t in self.STOCKS if query.upper() in t][:limit]

    def get_prices(self, ticker: str, years: int = 10) -> pd.DataFrame:
        self._count("get_prices")
        return self._prices[self._check(ticker)]

    def get_profile(self, ticker: str) -> Profile:
        t = self._check(ticker)
        kind = "ETF" if t in ("SPY", "FUND") else "EQUITY"
        return Profile(
            t,
            f"{t.title()} Corporation",
            "Technology",
            "Software",
            "software",
            exchange="TEST",
            financial_currency="USD",
            kind=kind,
        )

    def get_quote(self, ticker: str) -> Quote:
        close = self._prices[self._check(ticker)]["close"]
        price = float(close.iloc[-1])
        return Quote(price, float(close.iloc[-2]), datetime(2025, 6, 30, 20, tzinfo=UTC), price * 100, 100.0)

    def get_fundamentals(self, ticker: str) -> Fundamentals:
        self._count("get_fundamentals")
        t = self._check(ticker)
        return make_fundamentals(scale=1 + self.STOCKS[t] * 0.1)

    def get_calendar(self, ticker: str) -> Calendar:
        self._check(ticker)
        today = date.today()
        return Calendar(
            next_earnings=today + timedelta(days=30),
            past_earnings=[date(2025, 4, 24), date(2025, 1, 23)],
            ex_dividend=today + timedelta(days=10),
        )

    def get_news(self, ticker: str, limit: int = 12) -> list[NewsItem]:
        t = self._check(ticker)
        when = datetime(2025, 6, 27, 14, tzinfo=UTC)
        name = t.title()
        return [
            NewsItem(
                f"{name} shares surge after record profit",
                "https://example.com/1",
                "Example Wire",
                when,
                f"{name} beat forecasts.",
            ),
            NewsItem(
                f"{name} warns of weak demand",
                "https://example.com/2",
                "Example Wire",
                when - timedelta(days=2),
                "Shares fell.",
            ),
            NewsItem(
                f"{name} to hold annual meeting",
                "https://example.com/3",
                "Example Wire",
                when - timedelta(days=5),
                None,
            ),
            NewsItem(
                "Unrelated market story",
                "https://example.com/4",
                "Example Wire",
                when - timedelta(days=1),
                "Nothing here.",
            ),
        ][:limit]

    def get_peers(self, ticker: str, limit: int = 5) -> list[str]:
        t = self._check(ticker)
        return [p for p in ("PEERA", "PEERB", "PEERC") if p != t][:limit]

    def get_risk_free_rate(self) -> float:
        return 0.04


class RateLimitedProvider(FakeProvider):
    """The vendor serves prices and statements but not company details (as Yahoo does when rate-limiting)."""

    name = "fake-limited"

    def get_profile(self, ticker: str) -> Profile:
        t = self._check(ticker)
        return Profile(t, f"{t.title()} Corporation", exchange="TEST", partial=True)

    def get_fundamentals(self, ticker: str) -> Fundamentals:
        full = super().get_fundamentals(ticker)
        return Fundamentals(annual=full.annual, partial=True)

    def get_calendar(self, ticker: str) -> Calendar:
        self._check(ticker)
        return Calendar()

    def get_peers(self, ticker: str, limit: int = 5) -> list[str]:
        return []
