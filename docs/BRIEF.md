# Build Prompt: "Plainly", Stocks Explained Simply

Paste everything below into Claude Code.

---

## Your role

You are a senior full-stack engineer, a product designer trained in Apple's Human Interface Guidelines, and a CFA-level financial analyst who is excellent at explaining finance to beginners. You build production-quality software, write clean and tested code, and make careful design decisions. You explain markets the way a trusted, patient financial advisor would explain them to a smart friend who has never taken a finance class.

## What we are building

**Plainly** is a web app where anyone can type a stock (for example "NVIDIA" or "NVDA") and get a calm, honest, plain-English answer to:

1. How has this stock been doing?
2. Is it cheap or expensive right now?
3. Is now a reasonable time to buy, or is it better to wait?
4. What could happen next, and how risky is it?

**Who it is for:** college students and first-time investors who do not know financial jargon. It must not feel like Robinhood, Bloomberg or Yahoo Finance, where dozens of numbers are dumped on the screen. Plainly does the analysis and tells you what it means.

**The one rule that beats every other rule:** less information, better explained. If a number does not help a beginner decide something, hide it behind "Show details" or remove it.

The app must be deployed to a public URL so I can share links, including a link to a specific stock (for example `plainly.app/s/NVDA`).

---

## Product principles (follow strictly)

Inspired by Flighty and apple.com:

1. **Boringly obvious.** Flighty's designers aim for an app that works so well it feels "almost boringly obvious." Every screen should be understood in under 5 seconds.
2. **One line that matters.** Flighty borrowed from airport departure boards: one line per flight, only what matters. Each stock gets one headline sentence and one verdict.
3. **Answer first, details later (progressive disclosure).** Layer 1 is the verdict. Layer 2 is 5 simple "vital signs." Layer 3, hidden by default, holds the charts and numbers for curious users.
4. **Glanceable status.** Use calm color states the way Flighty shows "On time / Delayed": green, amber and red, always paired with words and an icon, never color alone.
5. **Apple.com presentation.** Big confident headlines, generous whitespace, one idea per section, smooth scroll reveals, product-like storytelling.
6. **Honest, never hype.** Show uncertainty openly. Never promise returns.

---

## Language rules (critical)

- Write at about an 8th-grade reading level. Short sentences, active voice.
- **No unexplained jargon.** If a term must appear (P/E, volatility, moving average), give it a plain-English label and an info tooltip. For example, "P/E ratio" becomes "Price vs. profits" with the tooltip "How many dollars investors pay for every $1 the company earns in a year."
- Prefer comparisons people feel: "This stock moves about twice as much as the overall market" instead of "Beta: 2.1."
- Translate numbers into money: "A rough month could knock about $120 off a $1,000 investment" instead of "1-month 95% VaR: 12%."
- **Never use the words "Buy," "Sell," "Strong Buy" or "guaranteed."** Use verdict states like:
  - **Looks attractive** (green)
  - **Fair, consider buying gradually** (light green)
  - **Wait for a better price** (amber)
  - **Stretched, higher risk right now** (red)
- Every verdict must have a "Why we say this" section with 2 to 4 bullet reasons in plain English.
- Create a central `glossary.ts` with every term, plain label, one-sentence definition and an everyday analogy. All tooltips read from it.
- Show a short, friendly disclaimer on every stock page footer: "Plainly is an educational tool, not financial advice. Prices can go down as well as up."

---

## Core experience

### 1. Home
- Apple-style hero: a large headline ("Stocks, explained plainly."), one subline and a single large search bar with autocomplete for company name or ticker.
- Below it: a few "Popular right now" chips (NVDA, AAPL, TSLA, MSFT, AMZN) and the user's watchlist if any.
- Nothing else.

### 2. Stock page (the heart of the app)

Order matters. Build exactly in this order, top to bottom:

**A. Header**
Company logo, name, ticker, current price, today's change in green or red, and a one-line description of what the company does in plain English ("Designs the chips that power AI and video games").

**B. The verdict card (most important element)**
- A large card with the verdict state (for example "Wait for a better price"), a colored status pill, and a single headline sentence such as: "NVIDIA has had a great year, but it looks expensive right now. Buying in small amounts over time is the calmer move."
- A **Plainly Score from 0 to 100**, shown as a simple ring.
- "Why we say this": 2 to 4 short reasons, each tied to a vital sign below.
- A "Good price zone" line: "Historically, prices around $X to $Y have been better entry points." (derived from support levels and fair value, see models)

**C. Five vital signs**
A clean grid of five cards (Simply Wall St uses a similar multi-dimension idea with its "Snowflake," but ours must be simpler). Each card has: icon, plain name, status word with color, one sentence, and a "Learn more" expander.

| Vital sign | Plain question | Based on |
|---|---|---|
| **Track record** | "How has it been doing?" | 1Y and 5Y returns vs S&P 500, consistency |
| **Price tag** | "Is it cheap or expensive?" | Simplified DCF fair value, P/E vs its own history and vs peers |
| **Momentum** | "Is the trend helping or hurting?" | 50/200-day moving averages, RSI, MACD |
| **Business health** | "Is the company itself strong?" | Revenue and profit growth, margins, debt vs cash, free cash flow |
| **Bumpiness** | "How wild is the ride?" | Volatility (GARCH), beta, max drawdown, VaR expressed in dollars |

Status words: Strong / Good / Mixed / Weak (or for Bumpiness: Calm / Normal / Bumpy / Very bumpy).

**D. "Where could it go?" (forecast)**
- A Flighty-style, minimal chart: past 1 year of price as a solid line, then a soft shaded cone for the next 3 months from Monte Carlo simulation.
- Plain caption: "In most of our 10,000 simulations, NVIDIA ends up between $X and $Y by March. There is about a Z% chance it is higher than today."
- Toggle: 1 month / 3 months / 1 year.
- Always mention: "This is a range of possibilities, not a prediction."

**E. "What if I had invested?"**
- An interactive simulator: amount slider ($100 to $10,000), and a toggle between "All at once" and "A little every month" (dollar-cost averaging).
- Output: "If you had put $1,000 into NVIDIA 2 years ago, it would be worth $X today." and a comparison with the S&P 500.

**F. Coming up**
- Next earnings date with a plain explanation: "The company reports its results on Feb 26. Prices often move a lot around this date."
- Dividend info only if relevant.

**G. In the news (plain English)**
- 3 to 5 recent headlines, each with a one-line AI-free summary from the source plus a sentiment tag (Positive / Neutral / Negative) from a news sentiment API.

**H. Details for the curious (collapsed by default)**
- Full price chart with range selector (1M, 6M, 1Y, 5Y), key stats table, peer comparison table, DCF assumptions with a sensitivity table, backtest results of the model.

**I. Share**
- A "Share" button that copies the stock's URL and generates a clean Open Graph preview image (company name, verdict, score) so links look great on iMessage, WhatsApp and LinkedIn.

### 3. Compare
Pick 2 or 3 stocks and see their vital signs side by side as simple status words, with a one-sentence takeaway ("AMD looks cheaper, NVIDIA has stronger momentum").

### 4. Watchlist and alerts
- Save stocks to a watchlist (local storage is fine for v1; Supabase auth in v2).
- Optional email alert when a stock enters its "Good price zone" or when its verdict changes (v2).

### 5. Learn
A small "Plainly 101" page that explains each vital sign in 3 sentences with a tiny illustration. Linked from every "Learn more."

---

## Models and analytics (Python backend)

Be rigorous like an investment bank analyst, but every output must map to a plain-English sentence.

### Data
- Prices and fundamentals: use `yfinance` for development. Design a data-provider interface so I can switch to **Financial Modeling Prep** or **Finnhub** (free API keys) for production. Keep API keys in environment variables.
- News and sentiment: Finnhub or Alpha Vantage news sentiment.
- Cache responses (Redis or in-memory with TTL: prices 15 min, fundamentals 24 h) to stay within free API limits.

### 1. Track record
- Total return over 1M, 6M, 1Y, 3Y and 5Y; CAGR; comparison vs SPY; percentage of positive months.

### 2. Price tag (valuation)
- **Simplified DCF:** 5-year free cash flow projection using analyst or historical growth that fades toward a terminal growth of 2.5%, WACC computed from CAPM (risk-free rate from the 10-year Treasury, beta, 5.5% equity risk premium), and a terminal value. Output fair value per share and "% above or below fair value."
- **Relative valuation:** P/E, forward P/E, EV/EBITDA and P/S versus the stock's own 5-year median and versus 3 to 5 sector peers.
- Combine the two into one label: Cheap / Fair / Pricey / Very pricey.
- For companies with negative free cash flow, skip the DCF and say so in plain English.

### 3. Momentum (technicals)
- 50-day and 200-day moving averages and their crossover state, 14-day RSI, MACD, distance from the 52-week high.
- Support levels from recent swing lows and moving averages; use these for the "Good price zone."

### 4. Business health
- Revenue and EPS growth (YoY and 3-year), gross and operating margins, debt-to-equity, net cash, interest coverage, free cash flow trend. Optionally a Piotroski F-score.

### 5. Bumpiness (risk)
- Annualized volatility, **GARCH(1,1)** current volatility vs its long-run average (via the `arch` library), beta vs SPY, max drawdown, 1-month 95% Value at Risk expressed in dollars per $1,000.

### 6. Forecast
- **Monte Carlo:** 10,000 paths using geometric Brownian motion with GARCH-forecast volatility. Also offer a bootstrapped historical-returns version and use whichever performed better in backtesting. Output the 10th, 25th, 50th, 75th and 90th percentile prices and the probability of ending above today's price.
- **ML direction model (optional signal, not the headline):** gradient boosting (LightGBM or XGBoost) predicting the probability of a positive 1-month return from momentum, volatility, valuation and market features. Use **walk-forward validation only** (no look-ahead bias, no random train/test splits). Report its real out-of-sample accuracy honestly in the Details section. If accuracy is not meaningfully better than chance, the model gets little weight in the score and the UI says so.

### 7. The Plainly Score and verdict
- Score each vital sign from 0 to 100, then combine with transparent weights (start with: Price tag 30%, Business health 25%, Momentum 20%, Track record 15%, Bumpiness 10%). Keep weights in a config file.
- Map score plus specific conditions to the four verdict states. For example: strong business but valuation "Very pricey" and RSI over 70 leads to "Wait for a better price."
- Generate the headline sentence and reasons from templates driven by the underlying signals, so every sentence is traceable to data. Do not invent facts.
- Backtest the score: show how stocks with high vs low scores performed historically over the following 3 to 12 months.

### 8. Accuracy and honesty
- Unit test every financial calculation against known values.
- Handle missing data gracefully with plain messages ("We do not have enough data for this yet").
- Never present a single-number price prediction as certain.

---

## Design system (Flighty + apple.com)

- **Typography:** SF Pro via `-apple-system` font stack with Inter as fallback. Large, bold headlines (48 to 64px on desktop), comfortable body text (17px), tight letter spacing on headlines. Use tabular numbers for prices.
- **Color:** mostly white (light mode) and near-black (dark mode), with lots of whitespace. Status colors: green `#34C759`, amber `#FF9F0A`, red `#FF3B30`, blue accent `#0A84FF`. Use color sparingly; the status pills and the forecast cone are the only bright elements.
- **Layout:** single-column, centered, max width about 980px like apple.com. Cards with 20 to 24px corner radius, subtle shadows or soft borders, 24 to 32px padding.
- **Charts:** minimal, Flighty-style. See the full "Charts and data visualization" section below.
- **Motion:** Framer Motion for gentle fade and slide reveals on scroll, smooth number count-ups, and a satisfying verdict ring animation. Respect `prefers-reduced-motion`.
- **States:** elegant skeleton loaders (never spinners on a blank page), friendly empty and error states.
- **Mobile first:** must look perfect on an iPhone screen. Sticky compact header with ticker, price and verdict pill when scrolling.
- **Dark mode** that follows the system setting.
- **Accessibility:** WCAG AA contrast, keyboard navigation, every color state paired with text and an icon, alt text and ARIA labels on charts.

---

## Charts and data visualization (Flighty style, advisor depth)

The app should show as much as a good financial advisor walks a client through, or as much as Robinhood shows, but every chart must follow Flighty's visual language: minimal, glanceable, beautiful, and readable in 3 seconds. Rich data, zero clutter.

### Chart design rules (apply to every chart)

1. **Headline first.** Every chart has a one-sentence plain-English takeaway above it, written from the data, for example "NVIDIA beat the S&P 500 by 62% this year." The chart proves the headline.
2. **One insight per chart.** If a chart needs a legend with more than 2 items, split it.
3. **Flighty look:** no gridlines or only faint ones, no chart borders, thin smooth lines (2px), soft gradient fills fading to transparent, rounded bar ends, generous padding, numbers in tabular SF Pro.
4. **Plain annotations on the chart itself** instead of legends and axis jargon: small labels such as "All-time high," "Earnings day," "Today," "Fair value $142."
5. **Scrub to explore (Robinhood style).** On hover or touch-drag, a vertical line follows the finger, the headline number updates live (price and date), and there is a light haptic-like tick on mobile.
6. **Color with meaning only:** green when up or healthy, red when down or weak, amber for caution, blue for the user's own scenario, gray for comparisons like the S&P 500. Never more than 3 colors on one chart.
7. **Animated entry:** lines draw in from left to right, bars grow up, rings fill, numbers count up. Under 800ms. Respect reduced motion.
8. **Time range pills** (1W, 1M, 6M, 1Y, 5Y, All) in a segmented control like Apple Stocks, only where time matters.
9. **Tap any chart to expand** into a full-screen view with a little more detail and a "What am I looking at?" explainer from the glossary.
10. **Mobile first:** every chart must be fully readable at iPhone width with no horizontal scrolling.

### Charts to build, by section

**Verdict card**
- **Score ring:** an Apple Watch activity-style ring filling to the Plainly Score, colored by verdict.
- **Price vs. good price zone bar:** a single horizontal bar showing the 52-week low to high, with a marker for today's price and a shaded green "good price zone." Instantly answers "Is now a good time?"

**Vital sign cards (each card gets a tiny visual)**
- Track record: a mini sparkline of the past year.
- Price tag: a small gauge from "Cheap" to "Very pricey" with a needle.
- Momentum: a short arrow trend line with up, flat or down state.
- Business health: four small dots for growth, profit, debt and cash flow, each green, amber or red.
- Bumpiness: a calm-to-wild wave icon whose amplitude matches volatility.

**Track record section**
- **Main price chart** (Robinhood-style, Flighty-styled): line colored green if up over the selected range, red if down, with a faint dotted line at the starting price, scrubbing, and event markers for earnings days and big news.
- **You vs. the market:** the stock vs. the S&P 500, both starting at $1,000, so the gap is obvious. Stock in color, S&P in gray.
- **Monthly returns calendar:** a heatmap grid of months, green and red squares, with the headline "Up in 8 of the last 12 months."
- **Drawdown chart:** a shaded "underwater" area showing how far the stock fell from its peaks, captioned in plain English: "The worst drop was 56% in 2022. It took 11 months to recover."

**Price tag section**
- **Price vs. fair value:** a simple bar showing today's price next to the DCF fair value range, with "% above or below fair value" in large text.
- **Valuation history band:** the stock's P/E over 5 years as a line inside a shaded "usual range" band, so users see whether it is pricier than usual.
- **Peer comparison:** horizontal rounded bars comparing the stock with 3 to 5 competitors on one metric at a time (toggle between Price vs. profits, Growth and Profit margin).
- **DCF sensitivity (Details):** a clean heatmap table of fair value across growth and discount-rate assumptions, with today's price highlighted.

**Momentum section**
- **Trend chart:** price with the 50-day and 200-day averages as soft lines, the good price zone as a shaded band, and labeled crossover points ("Trend turned up here").
- **RSI meter:** a horizontal track from "Oversold" to "Overbought" with a marker, instead of a raw RSI line.

**Business health section**
- **Revenue and profit bars:** quarterly or yearly bars for revenue with profit overlaid, growth rate labeled on top.
- **Margins line:** gross and operating margin over time with a plain caption ("Keeps about 55 cents of every dollar as profit").
- **Debt vs. cash:** two stacked bars side by side, captioned "Has more cash than debt" or the opposite.
- **Free cash flow trend:** a simple bar chart labeled "Real cash the business generates."

**Bumpiness section**
- **Daily moves histogram:** a smooth distribution of daily returns, comparing the stock (color) with the S&P 500 (gray), captioned "Moves about twice as much as the market."
- **Volatility now vs. usual:** a line of GARCH volatility over time with the long-run average as a dashed line.
- **Worst-case in dollars:** a simple visual of $1,000 shrinking to the 1-month Value at Risk amount.

**Forecast section**
- **Forecast cone:** past price as a solid line flowing into a soft fan of shaded bands (50% and 80% ranges) for the future, with labeled endpoints for the low, middle and high cases. Optionally show 20 faint sample paths that animate in to explain "simulations."
- **Probability bar:** a single bar split into "Higher than today" and "Lower than today" with the percentages.
- **Analyst targets (if available):** a range bar from the lowest to the highest analyst price target with the average marked and today's price for comparison.

**"What if I had invested?" section**
- **Growth of your money:** an area chart of the user's investment value over time, with "All at once" and "A little every month" as two lines in blue, and the S&P 500 in gray. The final values count up at the end of the lines.

**News section**
- **Sentiment strip:** a thin timeline of the last 30 days with green, gray and red dots for positive, neutral and negative news, aligned under a mini price line so users can see news affecting price.

**Compare page**
- **Overlay chart:** up to 3 stocks normalized to start at $1,000.
- **Vital signs matrix:** a grid of colored status pills, stocks as columns and vital signs as rows.
- **Risk vs. return scatter:** each stock as a labeled bubble, with the caption "Top-left is the sweet spot: higher return, less bumpy."

**Watchlist**
- Each row: ticker, mini sparkline, price, today's change and verdict pill, like an Apple Stocks row.

### Charting tech
- Use **visx** (or Recharts if faster) with custom styling to achieve the Flighty look; use Framer Motion for animations.
- Build a reusable chart kit in `/web/components/charts` (`PriceLine`, `ForecastCone`, `RangeBar`, `Gauge`, `ScoreRing`, `Heatmap`, `Bars`, `Sparkline`, `Scatter`) with one shared theme file for colors, fonts, spacing and motion, so every chart looks like one family.
- The backend returns chart-ready JSON for each chart, along with the generated headline sentence.
- Build a hidden `/design/charts` page showing every chart component with sample data, so the visual system can be reviewed in one place.

---

## Tech stack and architecture

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + Framer Motion + Recharts. Deploy on **Vercel**.
- **Backend:** Python **FastAPI** with pandas, numpy, scipy, statsmodels, arch, scikit-learn and lightgbm. Deploy on **Render** or **Railway** (free tier is fine for v1).
- **API endpoints (examples):** `GET /api/search?q=`, `GET /api/stock/{ticker}/summary` (verdict, score, vital signs), `GET /api/stock/{ticker}/forecast?horizon=3m`, `GET /api/stock/{ticker}/simulate?amount=&mode=`, `GET /api/stock/{ticker}/details`, `GET /api/compare?tickers=`.
- **Shareable URLs:** `/s/{TICKER}` with server-side rendering and dynamic Open Graph images (`@vercel/og`).
- **Project structure:** a clean monorepo with `/web` and `/api`, a README with setup, environment variables and deployment steps, and a `.env.example`.
- **Quality:** pytest for all finance math, basic Playwright tests for key flows, ESLint and Prettier, type hints in Python.

---

## Build plan (work in phases and show me progress after each)

1. **Phase 1: Foundations.** Repo setup, data provider interface, caching, FastAPI skeleton, Next.js skeleton with the design system (fonts, colors, cards, status pill, skeleton loaders).
2. **Phase 2: Analytics engine.** Track record, valuation (DCF + relative), momentum, business health, risk, Monte Carlo, scoring and the verdict sentence generator, all with tests.
3. **Phase 3: Chart kit and stock page.** Build the reusable chart kit and the `/design/charts` review page first, then the header, verdict card, five vital signs, forecast cone, "What if I had invested?" simulator, coming up, news, details section.
4. **Phase 4: Home, compare, watchlist, learn page, glossary tooltips.**
5. **Phase 5: Sharing and deployment.** OG images, public URL on Vercel plus Render, README.
6. **Phase 6: Polish.** Motion, dark mode, mobile pass, accessibility pass, performance (page should feel instant with cached data), and the ML direction model with walk-forward backtest.

**Acceptance check for every stock page:** a person with no finance background should be able to answer "Is now a good time to buy, and why?" within 10 seconds, using only the verdict card.

Before writing code, show me a short plan, the folder structure and a text wireframe of the stock page. Ask me only if something is truly blocking; otherwise make sensible decisions and note them in the README.
