"""End-to-end tests of every API route on fixed data (no network)."""

import re

import pytest
from fastapi.testclient import TestClient

from app import cache as cache_module
from app.main import app
from app.providers import set_provider
from tests.fakes import FakeProvider

BANNED = re.compile(r"\b(buy|sell|strong buy|guaranteed)\b", re.IGNORECASE)


@pytest.fixture(scope="module")
def fake():
    cache_module._cache = None  # fresh cache for this module
    provider = FakeProvider()
    set_provider(provider)
    yield provider
    set_provider(None)
    cache_module._cache = None


@pytest.fixture(scope="module")
def client(fake):
    return TestClient(app)


def strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from strings(v)


def test_summary_has_everything_the_verdict_card_needs(client):
    r = client.get("/api/stock/acme/summary")
    assert r.status_code == 200
    s = r.json()
    assert s["ticker"] == "ACME" and s["price"] > 0 and s["kind"] == "stock"
    v = s["verdict"]
    assert v["state"] in ("attractive", "fair", "wait", "stretched")
    assert 0 <= v["score"] <= 100 and v["headline"].startswith("Acme")
    assert 2 <= len(v["reasons"]) <= 4
    assert {r["vital"] for r in v["reasons"]} <= {x["id"] for x in s["vitals"]}
    assert [x["id"] for x in s["vitals"]] == ["track_record", "price_tag", "momentum", "business_health", "bumpiness"]
    assert all(x["available"] and x["status"] and x["sentence"] and x["mini"] for x in s["vitals"])
    z = s["zone"]
    assert z["low"] < z["high"] and z["low_52w"] <= s["price"] <= z["high_52w"] * 1.001
    assert s["coming_up"]["earnings"]["text"].startswith("The company reports its results on")
    assert s["disclaimer"].startswith("Plainly is an educational tool, not financial advice.")


def test_sections_give_each_chart_a_headline(client):
    sec = client.get("/api/stock/ACME/sections").json()
    ids = {k: [c["id"] for c in charts] for k, charts in sec.items()}
    assert ids["track_record"] == ["vs_market", "monthly_returns", "drawdown"]
    assert ids["price_tag"] == ["fair_value", "pe_history", "peers"]
    assert ids["momentum"] == ["trend", "rsi"]
    assert ids["business_health"] == ["revenue_profit", "margins", "debt_cash", "free_cash_flow"]
    assert ids["bumpiness"] == ["daily_moves", "volatility", "worst_case"]
    for charts in sec.values():
        for c in charts:
            nested = c.get("versions") or c.get("metrics")
            heads = [v["headline"] for v in nested.values()] if nested else [c["headline"]]
            assert all(h and h.endswith(".") for h in heads)


def test_price_chart_ranges_and_markers(client):
    p = client.get("/api/stock/ACME/price").json()
    assert list(p["ranges"]) == ["1W", "1M", "6M", "1Y", "5Y", "All"] and p["default_range"] == "1Y"
    one_year = p["ranges"]["1Y"]
    assert len(one_year["points"]) <= 240 and "over the past year" in one_year["headline"]
    assert {m["kind"] for m in p["markers"]} == {"earnings", "high"}


@pytest.mark.parametrize("horizon", ["1m", "3m", "1y"])
def test_forecast_is_a_range_not_a_point(client, horizon):
    f = client.get(f"/api/stock/ACME/forecast?horizon={horizon}").json()
    assert f["available"] and f["paths"] == 10_000 and f["method"] in ("gbm", "bootstrap", "fhs")
    last = f["cone"][-1]
    assert last["p10"] < last["p25"] < last["p50"] < last["p75"] < last["p90"]
    assert f["cone"][0]["p10"] == pytest.approx(f["start"]) and f["end"]["low"] == pytest.approx(last["p10"])
    assert 0 < f["prob_above"] < 1 and len(f["sample_paths"]) == 20
    assert "10,000 simulations" in f["caption"] and "chance it is higher than today" in f["caption"]
    assert f["note"] == "This is a range of possibilities, not a prediction."
    assert f["tested"]["windows"] >= 12


def test_forecast_rejects_unknown_horizon(client):
    assert client.get("/api/stock/ACME/forecast?horizon=10y").status_code == 422


def test_simulate_scales_with_amount_and_validates_input(client):
    a = client.get("/api/stock/ACME/simulate?amount=1000&mode=lump&years=2").json()
    b = client.get("/api/stock/ACME/simulate?amount=2000&mode=lump&years=2").json()
    assert a["available"] and b["value"] == pytest.approx(2 * a["value"])
    assert a["value"] == pytest.approx(1000 * a["multiples"]["lump"], rel=1e-4)
    assert a["per_dollar"]["lump"][0] == pytest.approx(1.0) and a["per_dollar"]["monthly"][0] == pytest.approx(1.0)
    assert len(a["dates"]) == len(a["per_dollar"]["market_lump"])
    assert a["sentence"].startswith("If you had put $1,000 into Acme 2 years ago")
    monthly = client.get("/api/stock/ACME/simulate?amount=1000&mode=monthly&years=2").json()
    assert "a little every month" in monthly["sentence"]
    assert client.get("/api/stock/ACME/simulate?amount=50").status_code == 422
    assert client.get("/api/stock/ACME/simulate?amount=20000").status_code == 422


def test_news_is_labelled_and_related_stories_come_first(client):
    n = client.get("/api/stock/ACME/news").json()
    titles = [i["title"] for i in n["items"]]
    assert "Unrelated market story" not in titles and len(titles) == 3
    by_title = {i["title"]: i["sentiment"] for i in n["items"]}
    assert by_title["Acme shares surge after record profit"] == "Positive"
    assert by_title["Acme warns of weak demand"] == "Negative"
    assert by_title["Acme to hold annual meeting"] == "Neutral"
    assert all(i["sentiment_source"] == "word list" for i in n["items"])
    assert n["strip"]["headline"].endswith(".")


def test_details_expose_assumptions_and_model_tests(client):
    d = client.get("/api/stock/ACME/details").json()
    assert d["dcf"]["fair_value"] > 0 and len(d["dcf"]["sensitivity"]["values"]) == 5
    assert d["dcf"]["sensitivity"]["values"][2][2] == pytest.approx(d["dcf"]["fair_value"], rel=1e-3)
    assert sum(p["weight"] for p in d["score"]["parts"]) == pytest.approx(1.0)
    assert len(d["peers"]) == 4 and d["peers"][0]["is_self"]
    methods = d["forecast_test"]["methods"]
    assert {m["method"] for m in methods} == {"gbm", "bootstrap", "fhs"} and sum(m["used"] for m in methods) == 1


def test_compare_two_and_three_stocks(client):
    c = client.get("/api/compare?tickers=ACME,PEERA,PEERB").json()
    assert [s["ticker"] for s in c["stocks"]] == ["ACME", "PEERA", "PEERB"]
    assert len(c["rows"]) == 5 and len(c["overlay"]["series"]) == 3 and c["takeaway"].endswith(".")
    assert all(s["points"][0]["v"] == pytest.approx(1000) for s in c["overlay"]["series"])
    assert client.get("/api/compare?tickers=ACME").status_code == 400
    assert client.get("/api/compare?tickers=ACME,PEERA,PEERB,PEERC").status_code == 400


def test_watchlist_rows_skip_unknown_tickers(client):
    w = client.get("/api/watchlist?tickers=ACME,NOPE,PEERA").json()
    assert [r["ticker"] for r in w["rows"]] == ["ACME", "PEERA"]
    assert w["rows"][0]["verdict"]["label"] and len(w["rows"][0]["sparkline"]) > 10


def test_unknown_and_malformed_tickers_get_a_friendly_404(client):
    for bad in ("NOPE", "a b", "DROP%20TABLE", "x" * 40):
        r = client.get(f"/api/stock/{bad}/summary")
        assert r.status_code == 404 and "could not find" in r.json()["detail"]


def test_fund_skips_company_checks_gracefully(client):
    s = client.get("/api/stock/FUND/summary").json()
    by_id = {v["id"]: v for v in s["vitals"]}
    assert s["kind"] == "fund" and not by_id["price_tag"]["available"] and not by_id["business_health"]["available"]
    assert by_id["price_tag"]["sentence"] == "Funds hold many companies, so this check does not apply."
    assert s["verdict"]["score"] is not None
    sec = client.get("/api/stock/FUND/sections").json()
    assert sec["price_tag"] == [] and sec["business_health"] == []
    assert client.get("/api/stock/FUND/details").json()["dcf"] is None


def test_newly_listed_stock_says_there_is_not_enough_data(client):
    s = client.get("/api/stock/NEWCO/summary").json()
    track = next(v for v in s["vitals"] if v["id"] == "track_record")
    assert "not traded" in track["sentence"]
    f = client.get("/api/stock/NEWCO/forecast").json()
    assert f["available"] is False and f["message"] == "We do not have enough data for this yet."
    sim = client.get("/api/stock/NEWCO/simulate?years=2").json()
    assert sim["available"] is False


def test_search_and_popular(client):
    assert client.get("/api/search?q=acm").json()["results"][0]["ticker"] == "ACME"
    assert client.get("/api/search?q=").json() == {"results": []}
    assert [t["ticker"] for t in client.get("/api/popular").json()["tickers"]] == [
        "NVDA",
        "AAPL",
        "TSLA",
        "MSFT",
        "AMZN",
    ]


def test_our_own_words_never_use_banned_terms(client):
    payloads = [
        client.get(f"/api/stock/ACME/{part}").json() for part in ("summary", "sections", "price", "forecast", "details")
    ]
    payloads.append(client.get("/api/compare?tickers=ACME,PEERA").json())
    for text in strings(payloads):
        assert not BANNED.search(text), text


def test_repeat_requests_are_served_from_cache(client, fake):
    before = dict(fake.calls)
    for part in ("summary", "sections", "price", "details"):
        client.get(f"/api/stock/ACME/{part}")
    assert fake.calls == before


def test_details_report_model_evidence_honestly(client):
    v = client.get("/api/stock/ACME/details").json()["validation"]
    assert v["forecast"]["text"].endswith("The goal is 80%.")
    assert len(v["limits"]) == 3 and v["score"]["share_of_score"] == pytest.approx(0.45)
    # The sentence must match the numbers: no claim of predictive power without reliable evidence.
    if not any(r["reliable"] for r in v["score"]["rows"]):
        assert "did not reliably do better" in v["score"]["text"]
