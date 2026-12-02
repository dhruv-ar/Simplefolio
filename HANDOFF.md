# Plainly: handoff for a new chat

You are continuing work on **Plainly**, a web app that explains stocks in plain
English for first-time investors. This note is the full state of the project.
Read it first, then `docs/BRIEF.md` (the owner's original product brief, which
is still the spec), then `README.md`.

## 0. Where the code is

The code is NOT in this note. It is in the attached `plainly-source.zip`
(or in the GitHub repository `dhruv-ar/Simplefolio` once it has been pushed).
Unzip it, or check out the repo, before doing anything. If neither is
available, stop and ask the owner for the zip.

- 5 commits, latest "Keep working when the data source rate-limits; one-click
  Render blueprint" (plus one handoff commit adding this file and the brief).
- About 120 files: Python API in `api/`, Next.js site in `web/`.
- Nothing has been pushed to GitHub and nothing is deployed. There is no live URL.

## 1. What the owner wants (in their words, paraphrased)

- Follow `docs/BRIEF.md` thoroughly. Build in the 6 phases it lists and show
  progress after each.
- "Make sure the models (DCF, Monte Carlo, etc.) are great and give as
  accurate predictions as possible", then they will give feedback.
- Push the code to GitHub `https://github.com/dhruv-ar/Simplefolio` and get a
  **live website link** they can open. This is their top priority right now.
- They are not a developer by tone: keep explanations plain and steps short.

## 2. Status by phase

| Phase | State |
|---|---|
| 1. Foundations | Done |
| 2. Analytics engine with tests | Done, 115 tests passing |
| 3. Chart kit + stock page | Done (sections A to I of the brief) |
| 4. Home, compare, watchlist, learn | Home (search, popular chips, watchlist rows) done. `/compare`, `/watchlist`, `/learn` pages NOT built; nav links to them 404. API routes for compare and watchlist already exist. |
| 5. Sharing + deployment | Share button done. Open Graph image NOT done. `render.yaml` written but never tried on Render. Not deployed. |
| 6. Polish + ML model | NOT done: ML direction model (LightGBM, walk-forward), Playwright tests, motion/a11y/perf pass. |

## 3. Blockers that need the owner

1. **GitHub push is refused.** The Claude session's GitHub connection only
   reaches two repos under `VedantKejariwal`. `dhruv-ar/Simplefolio` exists and
   is empty, but Claude has no push access. Owner must open
   https://claude.ai/connect-github, connect as `dhruv-ar`, and install the
   Claude GitHub App on `Simplefolio`. Then: attach the repo with push access
   and `git push -u origin main`. (Earlier they gave the name `dhruvar_`, which
   was wrong; `dhruv-ar` is correct.)
2. **Hosting needs their accounts.** Plan: Render > New > Blueprint > pick the
   repo > Apply. `render.yaml` defines two free services: `plainly-api`
   (Python) and `plainly` (the Next.js site, the public link). The site finds
   the API through `API_URL` (a bare `host:port` is accepted, see
   `web/lib/apiUrl.ts`). Untested on Render: expect to fix the first build.
   Alternative: site on Vercel (Root Directory `web`, env `API_URL`).
3. **Yahoo Finance rate-limits cloud servers** (see section 7).

## 4. Run and check

```bash
cd api && python -m venv .venv && .venv/bin/pip install -r requirements.txt pytest ruff
.venv/bin/uvicorn app.main:app --port 8000
```

```bash
cd web && npm install && npm run dev        # http://localhost:3000, stock page at /s/NVDA
```

```bash
cd api && .venv/bin/python -m pytest -q     # 115 tests, offline (uses tests/fakes.py)
cd api && .venv/bin/ruff check app tests scripts
cd web && npm run lint && npm run typecheck && npm run build
cd api && .venv/bin/python -m scripts.validate_models   # replays models on 62 stocks, a few minutes, needs network
```

Note: `requirements.txt` leaves out `lightgbm` and `scikit-learn` on purpose
(not used at runtime yet, keeps the free host small). Add them back for the ML
phase.

## 5. How it is built

```
api/
  app/providers/base.py            data-provider interface + dataclasses (Profile, Quote, Period, Fundamentals, ...)
  app/providers/yfinance_provider.py   the only working provider
  app/providers/__init__.py        CachedProvider (per-method TTL) + factory; fmp/finnhub/alphavantage are referenced but NOT written
  app/cache.py                     TTL cache, memory or Redis
  app/analytics/                   pure functions, one module per vital sign:
     track_record.py  valuation.py  momentum.py  health.py  risk.py  forecast.py  score.py  sentiment.py
  app/language/templates.py        EVERY sentence shown to users (templates + based_on); fmt.py formats numbers
  app/services/analysis.py         build_analysis(ticker): fetch, run all models, verdict; cached
  app/services/payloads.py         chart-ready JSON for each route, each chart with its headline
  app/routers/stock.py             /api/search, /api/stock/{t}/summary|sections|price|forecast|simulate|news|details, /api/compare, /api/watchlist
  app/data/companies.json          hand-written plain names + one-line descriptions (~60 tickers)
  app/data/model_validation.json   output of scripts/validate_models.py, shown in Details
  config/scoring.toml              weights, thresholds, all model assumptions
  tests/                           115 tests; fakes.py has FakeProvider and RateLimitedProvider
web/
  app/page.tsx                     home
  app/s/[ticker]/page.tsx          stock page (server component, Suspense, fetches summary fresh)
  app/design/charts/page.tsx       hidden gallery of every chart with sample data
  components/charts/               chart kit: PriceLine, ForecastCone, RangeBar/RsiMeter/SplitBar, Gauge, ScoreRing,
                                   MonthHeatmap/TableHeatmap, BarSeries/CompareBars/StackedPair, Sparkline, Scatter,
                                   Histogram, Mini (TrendArrow, HealthDots, Wave, ShrinkBar, SentimentStrip), ChartFrame, theme.ts
  components/stock/                Header (+StickyBar, Watch, Share), VerdictCard, VitalSigns, VitalCharts, Forecast, WhatIf, News, DetailsSection, StockPage
  components/ui/                   Card, StatusPill, InfoTip, Skeleton, Segmented, Expander, CountUp, Reveal, Icon
  lib/glossary.ts                  48 finance terms: plain label, definition, analogy (all tooltips read it)
  lib/types.ts                     TypeScript shapes of the API responses
  lib/useApi.ts                    browser data hook (goes through the /api rewrite in next.config.ts)
  lib/watchlist.ts                 localStorage watchlist
render.yaml                        Render blueprint (both services)
docs/BRIEF.md                      the owner's original brief
docs/plainly-walkthrough.mp4       86-second recording of the app on live data
```

Stack facts that bite: Next.js **16.4** with `cacheComponents` and
`partialPrefetching` (APIs differ from older Next: read
`web/node_modules/next/dist/docs/` before writing page code), React 19,
Tailwind v4 (tokens in `app/globals.css`), visx 4, `motion`. Python 3.13,
pandas 3, FastAPI, `arch` for GARCH.

## 6. The models: what was decided and what testing showed

All tested by replaying history on 62 large US stocks, using only data
available at each past date (`scripts/validate_models.py`).

**Forecast (Monte Carlo).** Three methods compete per stock: bell-curve GBM
with GARCH volatility, block-bootstrapped history, and filtered historical
simulation (GARCH + the stock's own real shocks). The one with the lowest
pinball loss on that stock's own 1-month walk-forward backtest is used.
GARCH is the asymmetric GJR form with one-day shocks capped at 3 standard
deviations; drift is the CAPM required return (bounded 3% to 14%), not the
stock's past return. Result: 7,056 one-month forecasts, real price inside the
80% range 80.0% of the time and inside the 50% range 49%; three months 81% and
50%. One year about 79%, with misses skewed upward (survivor-biased list).

**Fair value (DCF).** Changed from the brief after testing 60+ variants:
- 10 projected years with growth fading linearly to 2.5% (brief said 5).
  Rank agreement with analyst targets 0.45 vs 0.28.
- Starting cash = average of trailing free cash flow and trailing net profit.
- Year-1 growth = analysts' sales growth estimate (then long-term estimate,
  then earnings growth, then own history), clipped to -10%..40%.
- Discount rate = WACC from CAPM with Blume-adjusted beta, 5.5% equity risk
  premium, bounded 7%..13%.
- Skipped with a plain reason for: banks/real estate, negative free cash flow,
  net debt above 60% of business value, foreign reporting currency, partial data.
- Result: rank agreement with analyst targets 0.43; the typical stock trades
  23% above the estimate (cautious by design). Extreme results (price over 3x
  the estimate) are worded without quoting a number.

**Price tag label** blends DCF (40%) and relative valuation (60%): P/E and
other profit multiples vs the stock's own 5-year median and vs peers.
Price-to-sales is used only when there are no profits. Peers: same industry
first, at least 1% of the company's size, large sector names as top-up, at
least 3 needed for a median.

**Plainly Score.** Weighted average per the brief (Price tag 30, Business
health 25, Momentum 20, Track record 15, Bumpiness 10). **Testing found it
does not predict returns**: high minus low score groups differed by +0.4% at
3 months, +0.5% at 6, -7% at 12, none statistically meaningful. Only the
price-based 45% could be replayed. The app says this openly in Details and
presents the score as a summary of today. The weights were deliberately NOT
tuned to the backtest (62 survivor stocks would be overfitting). The owner has
not yet responded to this finding.

**Verdict rules** (in `analytics/score.py`): score bands 70/55/40, then caps:
Very pricey caps at "wait" (or "stretched" if also weak trend, very bumpy or
weak business); Pricey caps at "fair"; weak business caps at "wait"; very
bumpy caps at "fair"; partial data caps at "fair". Never the words Buy, Sell
or guaranteed (a test enforces it).

## 7. Yahoo Finance rate limiting (important for the live site)

Yahoo started returning 401/429 for the company-details endpoint (`.info`,
earnings calendar) from the build server, while prices, statements, news and
search kept working. The app now degrades instead of failing: profile and quote
come from the price endpoint, ratios are computed from statements, the DCF is
skipped (`partial_data`), the verdict is capped at "fair", the page shows a
notice (`summary.degraded` / `summary.notice`), and partial answers are cached
for only 2 to 3 minutes. Tested with `RateLimitedProvider` and observed live.
The lasting fix is a keyed provider: write `app/providers/fmp_provider.py`
(Financial Modeling Prep) and the news providers; the factory already expects
them. Finnhub's free tier has no price history, so it is news-only.

## 8. Known bugs and loose ends

- `/compare`, `/watchlist`, `/learn` 404 (nav links and "What is ...?" links point at them).
- Forecast chart: a few sample paths draw outside the plot area.
- Search box focus-ring fix (`!outline-none`) was applied but not looked at on screen.
- Tap-to-expand charts open full screen but do not add extra detail yet.
- Sentiment tags use a simple word list with yfinance (labelled as such on the page).
- `render.yaml` and the Vercel route are untested.
- No Open Graph image, no Playwright tests, no ML direction model, no email alerts (v2).

## 9. Lessons from this build (avoid repeating them)

- Do not cache the stock summary on the web side (`'use cache'` made an outage
  stick to pages). `web/lib/api.ts` fetches fresh; the API has its own cache.
- When restarting the web server, free the port with `fuser -k 3000/tcp`.
  `pkill -f "next start"` does not kill it, and tests then silently hit the old build.
- Wait for `/api/health` before requesting pages; the API takes a few seconds to import.
- Run `npx next typegen` before `tsc` after adding a route.
- Chart function props (`formatValue`, `onScrub`) cannot be passed from server components.
- Every user-facing sentence goes through `api/app/language/templates.py`. Do not write copy in the frontend that states facts about a stock.
- Check real output across several tickers after any model change (NVDA, AAPL,
  TSLA, AMZN, JPM, F, RIVN, KO, a fund like SPY, and a foreign filer like TSM).

## 10. What to do next, in order

1. Get the code onto GitHub (`dhruv-ar/Simplefolio`) once access is granted.
2. Deploy with the Render blueprint, fix whatever the first build shows, give
   the owner the live link, and check how often Yahoo limits it there.
3. If Yahoo limits the live site often, write the FMP provider (owner needs a free FMP key).
4. Phase 4: build `/compare` (overlay chart, vital-signs matrix, risk-vs-return
   scatter, takeaway; API ready), `/watchlist` (rows component exists), `/learn`
   ("Plainly 101", three sentences per vital sign, anchors `#track_record` etc.).
5. Phase 5: Open Graph image at `app/s/[ticker]/opengraph-image.tsx` with `next/og`.
6. Phase 6: ML direction model with walk-forward validation (report real
   accuracy; zero weight if it does not beat chance by 3 points, per
   `scoring.toml`), Playwright tests for key flows, polish pass.
7. Ask the owner for their decision on the two open model questions: keep the
   10-year DCF? keep the honest "score does not predict" framing, or pay for
   longer fundamentals data to re-weight it on evidence?
