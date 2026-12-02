"""When the data source only partly answers, the app keeps working and says so."""

import pytest
from fastapi.testclient import TestClient

from app import cache as cache_module
from app.cache import Cache, MemoryBackend
from app.config import get_settings
from app.main import app
from app.providers import PARTIAL_TTL_SECONDS, CachedProvider, set_provider
from app.providers.base import Fundamentals, Period, Quote
from app.services.analysis import fill_missing_ratios
from tests.fakes import FakeProvider, RateLimitedProvider


@pytest.fixture()
def client():
    cache_module._cache = None
    set_provider(RateLimitedProvider())
    yield TestClient(app)
    set_provider(None)
    cache_module._cache = None


def test_page_still_works_and_admits_what_is_missing(client):
    s = client.get("/api/stock/ACME/summary").json()
    assert s["degraded"] is True and "only partly answering" in s["notice"]
    assert s["verdict"]["state"] is not None and s["verdict"]["score"] is not None
    by_id = {v["id"]: v for v in s["vitals"]}
    assert all(by_id[k]["available"] for k in ("track_record", "momentum", "business_health", "bumpiness"))
    assert by_id["price_tag"]["available"]  # judged against its own past, from the statements
    fair = next(c for c in client.get("/api/stock/ACME/sections").json()["price_tag"] if c["id"] == "fair_value")
    assert fair["reason"] == "partial_data" and "only partly answering" in fair["unavailable"]
    assert client.get("/api/stock/ACME/forecast").json()["available"] is True
    assert client.get("/api/stock/ACME/details").status_code == 200


def test_unknown_ticker_is_still_a_404(client):
    assert client.get("/api/stock/NOPE/summary").status_code == 404


def test_healthy_answers_are_not_marked_degraded():
    cache_module._cache = None
    set_provider(FakeProvider())
    try:
        s = TestClient(app).get("/api/stock/ACME/summary").json()
        assert s["degraded"] is False and s["notice"] is None
    finally:
        set_provider(None)
        cache_module._cache = None


def test_partial_answers_are_cached_only_briefly():
    now = [0.0]
    cache = Cache(MemoryBackend(clock=lambda: now[0]))
    inner = RateLimitedProvider()
    provider = CachedProvider(inner, cache, get_settings())
    provider.get_fundamentals("ACME")
    provider.get_fundamentals("ACME")
    assert inner.calls["get_fundamentals"] == 1
    now[0] = PARTIAL_TTL_SECONDS + 1
    provider.get_fundamentals("ACME")
    assert inner.calls["get_fundamentals"] == 2  # asked again after three minutes, not a day


def test_fill_missing_ratios_from_statements():
    from datetime import date

    f = Fundamentals(
        annual=[
            Period(end=date(2024, 12, 31), revenue=1000.0, gross_profit=600.0, operating_income=250.0, eps_diluted=5.0)
        ]
    )
    fill_missing_ratios(f, Quote(price=100.0, previous_close=99.0, market_cap=4000.0))
    assert f.trailing_pe == pytest.approx(20.0)  # 100 / 5
    assert f.price_to_sales == pytest.approx(4.0)  # 4000 / 1000
    assert f.operating_margin == pytest.approx(0.25) and f.gross_margin == pytest.approx(0.60)
    # Values the vendor did supply are left alone.
    g = Fundamentals(annual=f.annual, trailing_pe=30.0)
    fill_missing_ratios(g, Quote(price=100.0, previous_close=99.0, market_cap=4000.0))
    assert g.trailing_pe == 30.0
