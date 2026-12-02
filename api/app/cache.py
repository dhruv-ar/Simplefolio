"""A small TTL cache with an in-memory backend and an optional Redis backend.

Free market-data APIs have tight limits, so every provider call and every
finished analysis goes through here. Prices live for 15 minutes and
fundamentals for 24 hours (see `config.Settings`).
"""

from __future__ import annotations

import logging
import pickle
import threading
import time
from collections.abc import Callable
from typing import Any, Protocol, TypeVar

from .config import get_settings

log = logging.getLogger(__name__)
T = TypeVar("T")
_MISSING = object()


class CacheBackend(Protocol):
    def get(self, key: str) -> Any: ...
    def set(self, key: str, value: Any, ttl: int) -> None: ...
    def clear(self) -> None: ...


class MemoryBackend:
    """Thread-safe dictionary with per-entry expiry."""

    def __init__(self, max_entries: int = 2000, clock: Callable[[], float] = time.monotonic):
        self._data: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()
        self._max = max_entries
        self._clock = clock

    def get(self, key: str) -> Any:
        with self._lock:
            hit = self._data.get(key)
            if hit is None:
                return _MISSING
            expires, value = hit
            if expires < self._clock():
                del self._data[key]
                return _MISSING
            return value

    def set(self, key: str, value: Any, ttl: int) -> None:
        with self._lock:
            if len(self._data) >= self._max:
                self._evict()
            self._data[key] = (self._clock() + ttl, value)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()

    def _evict(self) -> None:
        now = self._clock()
        expired = [k for k, (exp, _) in self._data.items() if exp < now]
        for k in expired:
            del self._data[k]
        if len(self._data) >= self._max:  # still full: drop the entries closest to expiry
            for k, _ in sorted(self._data.items(), key=lambda kv: kv[1][0])[: self._max // 10]:
                del self._data[k]


class RedisBackend:
    """Redis-backed cache. Falls back to a miss on any connection problem."""

    def __init__(self, url: str):
        import redis  # imported lazily so Redis is optional

        self._client = redis.Redis.from_url(url, socket_timeout=2)
        self._prefix = "plainly:"

    def get(self, key: str) -> Any:
        try:
            raw = self._client.get(self._prefix + key)
        except Exception as exc:  # pragma: no cover - network failure path
            log.warning("Redis get failed: %s", exc)
            return _MISSING
        return _MISSING if raw is None else pickle.loads(raw)

    def set(self, key: str, value: Any, ttl: int) -> None:
        try:
            self._client.setex(self._prefix + key, ttl, pickle.dumps(value))
        except Exception as exc:  # pragma: no cover
            log.warning("Redis set failed: %s", exc)

    def clear(self) -> None:  # pragma: no cover
        for k in self._client.scan_iter(self._prefix + "*"):
            self._client.delete(k)


class Cache:
    """`get_or_set` with per-key locks, so one slow fetch is not repeated in parallel."""

    def __init__(self, backend: CacheBackend):
        self.backend = backend
        self._locks: dict[str, threading.Lock] = {}
        self._locks_guard = threading.Lock()

    def _lock_for(self, key: str) -> threading.Lock:
        with self._locks_guard:
            return self._locks.setdefault(key, threading.Lock())

    def get(self, key: str) -> Any:
        value = self.backend.get(key)
        return None if value is _MISSING else value

    def set(self, key: str, value: Any, ttl: int) -> None:
        self.backend.set(key, value, ttl)

    def get_or_set(self, key: str, ttl: int, producer: Callable[[], T]) -> T:
        value = self.backend.get(key)
        if value is not _MISSING:
            return value
        with self._lock_for(key):
            value = self.backend.get(key)
            if value is not _MISSING:
                return value
            value = producer()
            self.backend.set(key, value, ttl)
            return value

    def clear(self) -> None:
        self.backend.clear()


_cache: Cache | None = None


def get_cache() -> Cache:
    global _cache
    if _cache is None:
        url = get_settings().redis_url
        backend: CacheBackend
        if url:
            try:
                backend = RedisBackend(url)
            except Exception as exc:  # pragma: no cover
                log.warning("Redis unavailable (%s); using in-memory cache", exc)
                backend = MemoryBackend()
        else:
            backend = MemoryBackend()
        _cache = Cache(backend)
    return _cache
