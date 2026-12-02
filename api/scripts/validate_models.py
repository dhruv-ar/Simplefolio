"""Replay Plainly's models through history and write the evidence to JSON.

Run from the `api` folder:

    python -m scripts.validate_models            # downloads data, takes a few minutes
    python -m scripts.validate_models --quick    # fewer stocks, for a smoke test

It answers three questions, using only data that was available at each past date:

1. Forecast ranges: how often did the real price land inside the range?
2. Plainly Score: did higher-scoring stocks go on to do better than lower-scoring ones?
3. Fair value: do our estimates line up with Wall Street price targets?

The result is saved to `app/data/model_validation.json` and shown in the app
under "Details for the curious".

Honest limits, also written into the output:
- The stock list is today's large companies, so it leaves out companies that
  failed or shrank (survivorship bias). That flatters past returns.
- Free data has only about four years of company accounts, so the score replay
  covers the three price-based vital signs (track record, momentum, bumpiness),
  which make up 45% of the score. Price tag and business health cannot be
  replayed with this data.
"""

from __future__ import annotations

import argparse
import json
import math
import pickle
import warnings
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pandas as pd

from app.analytics import forecast as fc
from app.analytics.momentum import analyze_momentum
from app.analytics.risk import annualized_volatility, log_returns
from app.analytics.risk import score_bumpiness as bumpiness_score
from app.analytics.track_record import analyze_track_record, max_drawdown
from app.analytics.valuation import analyze_valuation, blume_beta
from app.config import get_scoring

warnings.simplefilter("ignore")

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "validation"
OUT = ROOT / "app" / "data" / "model_validation.json"
UNIVERSE = """AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO JPM V UNH XOM JNJ WMT PG MA HD COST KO PEP
MRK ABBV CVX BAC CRM ORCL AMD NFLX ADBE DIS CSCO INTC T VZ PFE NKE MCD BA CAT GE F GM UBER
PLTR SNAP COIN RIVN SHOP PYPL SBUX TGT LOW IBM QCOM MU GS MS C WFC BRK-B LLY TMO""".split()
BENCH = "SPY"
CFG = get_scoring()


def load(ticker: str) -> dict | None:
    """Price history and fundamentals for one ticker, cached on disk."""
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{ticker}.pkl"
    if path.exists():
        return pickle.loads(path.read_bytes())
    from app.providers.yfinance_provider import YFinanceProvider

    p = YFinanceProvider()
    try:
        data: dict = {"prices": p.get_prices(ticker, 12)}
        if ticker != BENCH:
            data.update(profile=p.get_profile(ticker), quote=p.get_quote(ticker), fund=p.get_fundamentals(ticker))
    except Exception as exc:
        print(f"  skipped {ticker}: {exc}")
        return None
    path.write_bytes(pickle.dumps(data))
    return data


def drift_for(data: dict) -> float:
    beta = data["fund"].beta if data.get("fund") else None
    b = blume_beta(beta) if beta and 0 < beta < 5 else 1.0
    f = CFG["forecast"]
    return fc.expected_drift(0.04, b, CFG["valuation"]["equity_risk_premium"], f["drift_floor"], f["drift_cap"])


# ----------------------------------------------------------- 1. forecast ranges
def forecast_job(args: tuple[str, int]) -> list[dict]:
    ticker, horizon = args
    data = load(ticker)
    if data is None:
        return []
    bt = fc.backtest_methods(
        data["prices"]["adj_close"],
        drift_for(data),
        horizon_days=horizon,
        max_windows=200,
        asymmetric=True,
        shock_cap=CFG["forecast"]["shock_cap"],
    )
    if bt is None:
        return []
    return [
        dict(
            ticker=ticker,
            horizon=horizon,
            method=r.method,
            windows=r.windows,
            c80=r.coverage_80,
            c50=r.coverage_50,
            pinball=r.pinball,
            up=r.hit_rate_up,
            prob_up=r.mean_prob_up,
        )
        for r in bt.results
    ]


def forecast_validation(tickers: list[str], workers: int) -> dict:
    jobs = [(t, h) for t in tickers for h in (21, 63)]
    with ProcessPoolExecutor(workers) as pool:
        rows = [r for res in pool.map(forecast_job, jobs, chunksize=2) for r in res]
    df = pd.DataFrame(rows)
    out = []
    for (horizon, method), g in df.groupby(["horizon", "method"]):
        w = g["windows"]
        out.append(
            {
                "horizon_days": int(horizon),
                "method": method,
                "forecasts": int(w.sum()),
                "stocks": int(g["ticker"].nunique()),
                "inside_80_range": float(np.average(g["c80"], weights=w)),
                "inside_50_range": float(np.average(g["c50"], weights=w)),
                "error": float(np.average(g["pinball"], weights=w)),
                "ended_higher": float(np.average(g["up"], weights=w)),
                "average_chance_higher_given": float(np.average(g["prob_up"], weights=w)),
            }
        )
    return {"results": out}


# ------------------------------------------------------------- 2. Plainly Score
def score_job(ticker: str) -> list[dict]:
    data, bench = load(ticker), load(BENCH)
    if data is None or bench is None:
        return []
    prices = data["prices"]
    adj, close = prices["adj_close"], prices["close"]
    bench_adj = bench["prices"]["adj_close"]
    w = CFG["weights"]
    rows = []
    month_ends = adj.resample("ME").last().index
    for when in month_ends:
        past_adj = adj.loc[:when]
        if len(past_adj) < 3 * 252 + 20 or when > adj.index[-1] - pd.DateOffset(months=3):
            continue
        past_bench = bench_adj.loc[:when]
        track = analyze_track_record(past_adj, past_bench).score
        momentum = analyze_momentum(close.loc[:when]).score
        vol = annualized_volatility(log_returns(past_adj).tail(252))
        dd = max_drawdown(past_adj.tail(5 * 252))
        bump = bumpiness_score(vol, dd.depth if dd else None)
        if track is None or momentum is None or bump is None:
            continue
        total = w["track_record"] + w["momentum"] + w["bumpiness"]
        score = (track * w["track_record"] + momentum * w["momentum"] + bump * w["bumpiness"]) / total
        row = {"ticker": ticker, "date": when, "score": score}
        start, bench_start = float(past_adj.iloc[-1]), float(past_bench.iloc[-1])
        for months in (3, 6, 12):
            end = when + pd.DateOffset(months=months)
            if end > adj.index[-1]:
                row[f"excess_{months}m"] = np.nan
                continue
            stock_ret = float(adj.loc[:end].iloc[-1]) / start - 1
            bench_ret = float(bench_adj.loc[:end].iloc[-1]) / bench_start - 1
            row[f"return_{months}m"] = stock_ret
            row[f"excess_{months}m"] = stock_ret - bench_ret
        rows.append(row)
    return rows


def score_validation(tickers: list[str], workers: int) -> dict:
    with ProcessPoolExecutor(workers) as pool:
        rows = [r for res in pool.map(score_job, tickers, chunksize=2) for r in res]
    df = pd.DataFrame(rows)
    # Rank within each month, so a strong or weak market does not drive the result.
    df["group"] = df.groupby("date")["score"].transform(
        lambda s: pd.qcut(s.rank(method="first"), 3, labels=["low", "middle", "high"]) if len(s) >= 9 else np.nan
    )
    df = df.dropna(subset=["group"])
    horizons = []
    for months in (3, 6, 12):
        col = f"excess_{months}m"
        part = df.dropna(subset=[col])
        by_month = part.groupby(["date", "group"], observed=True)[col].mean().unstack()
        spread = (by_month["high"] - by_month["low"]).dropna()
        # Months overlap when looking 6 or 12 months ahead, so widen the error estimate.
        effective = max(len(spread) / months, 1)
        t_stat = float(spread.mean() / (spread.std(ddof=1) / math.sqrt(effective))) if len(spread) > 2 else None
        horizons.append(
            {
                "months": months,
                "observations": int(len(part)),
                "months_tested": int(len(spread)),
                "average_extra_return_vs_market": {
                    g: float(part.loc[part["group"] == g, col].mean()) for g in ("high", "middle", "low")
                },
                "beat_the_market_share": {
                    g: float((part.loc[part["group"] == g, col] > 0).mean()) for g in ("high", "middle", "low")
                },
                "high_minus_low": float(spread.mean()),
                "high_beat_low_share_of_months": float((spread > 0).mean()),
                "t_stat": t_stat,
            }
        )
    return {
        "covers": ["track_record", "momentum", "bumpiness"],
        "share_of_score": CFG["weights"]["track_record"] + CFG["weights"]["momentum"] + CFG["weights"]["bumpiness"],
        "first_month": df["date"].min().strftime("%Y-%m"),
        "last_month": df["date"].max().strftime("%Y-%m"),
        "stocks": int(df["ticker"].nunique()),
        "horizons": horizons,
    }


# ---------------------------------------------------------------- 3. fair value
def valuation_validation(tickers: list[str]) -> dict:
    rows = []
    for t in tickers:
        d = load(t)
        if d is None:
            continue
        f, q = d["fund"], d["quote"]
        v = analyze_valuation(
            q.price,
            d["prices"]["close"],
            f,
            [],
            0.045,
            q.market_cap,
            q.shares_outstanding,
            d["profile"].sector,
            CFG["valuation"],
        )
        rows.append(
            {
                "ticker": t,
                "premium": v.dcf_premium,
                "skipped": v.dcf_skipped,
                "label": v.label,
                "target_upside": f.target_mean / q.price - 1 if f.target_mean else None,
            }
        )
    df = pd.DataFrame(rows)
    have = df.dropna(subset=["premium", "target_upside"])
    upside = -np.log1p(have["premium"])  # our estimate's implied upside, in log terms
    return {
        "stocks": int(len(df)),
        "with_estimate": int(df["premium"].notna().sum()),
        "skipped": {k: int(n) for k, n in df["skipped"].value_counts().items()},
        "median_price_vs_estimate": float(have["premium"].median()),
        "middle_half_from": float(have["premium"].quantile(0.25)),
        "middle_half_to": float(have["premium"].quantile(0.75)),
        "rank_agreement_with_analyst_targets": float(upside.corr(np.log1p(have["target_upside"]), method="spearman")),
        "labels": {k: int(n) for k, n in df["label"].value_counts().items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--quick", action="store_true", help="use 12 stocks")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    tickers = UNIVERSE[:12] if args.quick else UNIVERSE

    print(f"Loading {len(tickers)} stocks ...")
    tickers = [t for t in tickers if load(t) is not None]
    load(BENCH)
    print("1/3 forecast ranges ...")
    forecasts = forecast_validation(tickers, args.workers)
    print("2/3 Plainly Score ...")
    scores = score_validation(tickers, args.workers)
    print("3/3 fair value ...")
    valuation = valuation_validation(tickers)

    result = {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "stocks": len(tickers),
        "limits": [
            "The stock list is today's large companies, so it leaves out companies that failed or shrank. That flatters past returns.",
            "The score test covers the three price-based vital signs (45% of the score). Free data does not go back far enough to replay Price tag and Business health.",
            "Past patterns can stop working. None of this makes any result certain.",
        ],
        "forecast": forecasts,
        "score": scores,
        "valuation": valuation,
    }
    OUT.write_text(json.dumps(result, indent=2))
    print(f"\nSaved {OUT}\n")
    print(json.dumps({"forecast": forecasts, "score": scores["horizons"], "valuation": valuation}, indent=1))


if __name__ == "__main__":
    main()
