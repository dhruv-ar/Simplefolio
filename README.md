# Plainly

Stocks, explained plainly. Type a company and get a calm, honest, plain-English
answer: how it has been doing, whether the price looks cheap or expensive,
whether now is a reasonable time, and how bumpy the ride could be.

Plainly is an educational tool, not financial advice.

## Status

| Phase | State |
|---|---|
| 1. Foundations (data layer, cache, API, design system) | Done |
| 2. Analytics engine with tests | Done |
| 3. Chart kit and stock page | Done |
| 4. Home, compare, watchlist, learn | Home search and watchlist rows done; compare, watchlist and learn pages to do |
| 5. Sharing and deployment | To do (needs Vercel and Render accounts) |
| 6. Polish and the ML direction model | To do |

## Run it locally

Needs Python 3.11+ and Node 20+.

```bash
# API
cd api
python -m venv .venv && .venv/bin/pip install -r requirements.txt pytest ruff
.venv/bin/uvicorn app.main:app --reload --port 8000
```

```bash
# Web (in a second terminal)
cd web
npm install
npm run dev
```

Open http://localhost:3000. A stock page lives at `/s/NVDA`. Every chart
component with sample data is at `/design/charts`.

Copy `.env.example` to `.env` to change settings. No keys are needed for
development.

A recorded walkthrough of the app on live data is in `docs/plainly-walkthrough.mp4`.

## Deploying

- **Simplest, everything on Render:** New > Blueprint, pick this repository,
  Apply. `render.yaml` creates the API and the website and connects them. The
  public address is the `plainly` service. (Not yet tried on Render itself.)
- **Or everything on Vercel (two projects from this one repository):**
  1. API: import the repository, set Root Directory to `api`, deploy.
     Vercel runs the FastAPI app from `api/index.py` (Python 3.12).
  2. Website: import the repository again, set Root Directory to `web`, add the
     environment variable `API_URL` with the API project's address
     (for example `https://plainly-api.vercel.app`), deploy. If you change
     `API_URL` later, redeploy, because it is read at build time.
- Free hosting sleeps when idle, so the first visit after a quiet spell can take
  about a minute.
- Yahoo Finance rate-limits cloud servers. When it refuses company details the
  app keeps working from prices and statements, shows a notice, skips the
  cash-flow estimate and caps the verdict at "Fair, consider buying gradually".
  A keyed data provider (FMP) would remove this; it is not written yet.

## Checks

```bash
cd api && .venv/bin/python -m pytest          # 115 tests, no network needed
cd api && .venv/bin/ruff check app tests scripts
cd web && npm run lint && npm run typecheck && npm run build
```

## How it is put together

```
api/   Python FastAPI
  app/providers/    data-provider interface + yfinance implementation
  app/analytics/    one module per vital sign, plus forecast and score (pure functions)
  app/language/     every sentence shown to users, built from templates
  app/services/     runs the models for a stock and shapes chart-ready JSON
  app/routers/      HTTP routes
  config/scoring.toml   score weights, thresholds and model assumptions
  scripts/validate_models.py   replays the models through history
web/   Next.js (App Router), TypeScript, Tailwind
  components/charts/   the chart kit (one theme file)
  components/stock/    the stock page, section by section
  lib/glossary.ts      every finance term with a plain label, definition and analogy
```

API routes: `/api/search`, `/api/stock/{ticker}/summary`, `/sections`, `/price`,
`/forecast?horizon=1m|3m|1y`, `/simulate`, `/news`, `/details`, `/api/compare`,
`/api/watchlist`.

## How the models were checked

`python -m scripts.validate_models` (from `api/`) replays the models on 62 large
US companies, using only data available at each past date. Results are saved to
`api/app/data/model_validation.json` and shown in the app under "Details for the
curious".

| Model | What the replay showed |
|---|---|
| Forecast ranges | 7,056 one-month forecasts: the real price landed inside the 80% range 80% of the time and inside the 50% range 49%. Three months: 81% and 50%. |
| Fair value (DCF) | Rank agreement with analyst price targets of 0.43. Cautious by design: the typical large company trades 23% above the estimate. |
| Plainly Score | Higher-scoring stocks did **not** reliably beat lower-scoring ones over the next 3 to 12 months. The app says so, and presents the score as a summary of today, not a forecast. |

Limits: the stock list is today's survivors, and free data only allows the
price-based 45% of the score to be replayed.

## Decisions made along the way

- **DCF projects 10 years, not 5.** Tested on 62 companies, a 10-year fade
  agreed far better with analyst targets (0.45 vs 0.28). Change
  `projection_years` in `config/scoring.toml` to go back.
- **DCF starts from the average of free cash flow and net profit**, not free
  cash flow alone. Raw free cash flow swings with spending cycles; this halved
  the spread of estimates.
- **DCF growth comes from analysts' sales estimates**, not earnings estimates,
  which often include one-off rebounds.
- **The DCF is skipped, with a plain explanation,** for banks and real estate,
  negative cash flow, debt-heavy companies and companies reporting in another
  currency.
- **Beta is Blume-adjusted and the discount rate is kept between 7% and 13%.**
- **Price-to-sales is only used when a company has no profits to compare.**
- **Three forecast methods compete per stock** (bell-curve with GARCH,
  reshuffled history, GARCH with the stock's real shocks). The one with the
  lowest error on that stock's own history is used.
- **Forecast drift is the CAPM required return**, not the stock's past average
  return, which is too noisy to project.
- **GARCH uses the asymmetric (GJR) form and caps one-day shocks at 3 standard
  deviations.** Both improved forecast accuracy in testing.
- **A very bumpy stock is never "Looks attractive" outright.** It is capped at
  "Fair, consider buying gradually".
- **The Price tag card uses Cheap / Fair / Pricey / Very pricey** as its status
  words, since "Strong" or "Weak" reads oddly for a price.
- **Charts are hand-styled SVG on visx primitives** with Motion, not stock
  Recharts, for scrubbing, drawn-in lines and on-chart labels.
- **Sentiment tags** come from the news API when it supplies a score. With
  yfinance there is none, so a fixed word list is used and labelled as such.
- **Company descriptions** are hand-written for about 60 popular tickers. Others
  get a sentence built from their industry. Nothing is machine-generated.
- **The web app does not cache stock lookups itself.** The API already caches
  them, and caching on both sides let a brief outage stick to a page.
- **Finnhub's free tier has no price history**, so it is planned as a news
  source only. The FMP provider and the news providers are not written yet.

## Known gaps

- `DATA_PROVIDER=fmp`, Finnhub and Alpha Vantage news are wired in the factory
  but their provider classes are not written yet.
- Compare, watchlist and learn pages, Open Graph images, deployment, the ML
  direction model and Playwright tests are still to do.
- A few of the forecast chart's sample paths draw outside the plot area.
