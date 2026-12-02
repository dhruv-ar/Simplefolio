"""Cache expiry and the fallback sentiment rule."""

from app.analytics import sentiment
from app.cache import Cache, MemoryBackend


def test_entries_expire_after_their_ttl():
    now = [0.0]
    cache = Cache(MemoryBackend(clock=lambda: now[0]))
    cache.set("k", 1, ttl=900)
    now[0] = 899
    assert cache.get("k") == 1
    now[0] = 901
    assert cache.get("k") is None


def test_get_or_set_calls_the_producer_once_until_expiry():
    now = [0.0]
    cache = Cache(MemoryBackend(clock=lambda: now[0]))
    calls = []
    produce = lambda: calls.append(1) or len(calls)  # noqa: E731
    assert cache.get_or_set("k", 60, produce) == 1
    assert cache.get_or_set("k", 60, produce) == 1
    now[0] = 61
    assert cache.get_or_set("k", 60, produce) == 2


def test_cached_none_is_a_hit_not_a_miss():
    cache = Cache(MemoryBackend())
    calls = []
    cache.get_or_set("k", 60, lambda: calls.append(1))
    cache.get_or_set("k", 60, lambda: calls.append(1))
    assert len(calls) == 1


def test_memory_backend_evicts_when_full():
    backend = MemoryBackend(max_entries=10)
    for i in range(25):
        backend.set(str(i), i, ttl=100 + i)
    assert len(backend._data) <= 10 and backend.get("24") == 24


def test_lexicon_sentiment():
    assert (
        sentiment.label(sentiment.lexicon_score("Nvidia shares surge after record profit beats forecasts"))
        == "Positive"
    )
    assert (
        sentiment.label(sentiment.lexicon_score("Stock plunges as company warns of weak demand and layoffs"))
        == "Negative"
    )
    assert sentiment.label(sentiment.lexicon_score("Company to hold annual meeting on Tuesday")) == "Neutral"
    assert sentiment.label(None) == "Neutral"
    assert sentiment.lexicon_score("gains and losses") == 0.0
