"""Runtime settings (environment variables) and scoring configuration (TOML)."""

from __future__ import annotations

import tomllib
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent
SCORING_FILE = ROOT / "config" / "scoring.toml"


class Settings(BaseSettings):
    """Values read from the environment. See `.env.example` for descriptions."""

    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    data_provider: str = "yfinance"  # yfinance | fmp
    news_provider: str = "auto"  # auto | yfinance | finnhub | alphavantage
    fmp_api_key: str = ""
    finnhub_api_key: str = ""
    alphavantage_api_key: str = ""

    redis_url: str = ""
    cors_origins: str = "http://localhost:3000"

    ttl_prices_seconds: int = 15 * 60
    ttl_fundamentals_seconds: int = 24 * 60 * 60
    ttl_news_seconds: int = 30 * 60
    ttl_search_seconds: int = 24 * 60 * 60
    ttl_analysis_seconds: int = 15 * 60

    benchmark_ticker: str = "SPY"
    price_history_years: int = 10

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_scoring() -> dict[str, Any]:
    """Score weights, thresholds and model assumptions from `config/scoring.toml`."""
    with SCORING_FILE.open("rb") as fh:
        cfg = tomllib.load(fh)
    total = sum(cfg["weights"].values())
    if abs(total - 1.0) > 1e-9:
        raise ValueError(f"Score weights must sum to 1, got {total}")
    return cfg
