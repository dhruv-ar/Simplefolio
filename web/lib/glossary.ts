/**
 * The single source of truth for every finance term Plainly shows.
 * `term` is the jargon name, `plain` is the label we actually show,
 * `definition` is one sentence at about an 8th-grade level, and `analogy`
 * ties it to everyday life. Every tooltip and "What am I looking at?" panel
 * reads from here.
 */
export interface GlossaryEntry {
  term: string;
  plain: string;
  definition: string;
  analogy: string;
}

export const glossary = {
  pe: {
    term: "P/E ratio",
    plain: "Price vs. profits",
    definition: "How many dollars investors pay for every $1 the company earns in a year.",
    analogy:
      "Like paying $300,000 for a coffee shop that makes $10,000 a year. That is 30 years of profit up front.",
  },
  forward_pe: {
    term: "Forward P/E",
    plain: "Price vs. next year's profits",
    definition:
      "How many dollars investors pay for every $1 the company is expected to earn over the next year.",
    analogy:
      "Like pricing a coffee shop on what it should make next year, once the new espresso machine is in.",
  },
  ev_ebitda: {
    term: "EV/EBITDA",
    plain: "Whole-company price vs. cash profits",
    definition:
      "The cost of the entire company, debt included, compared with the cash its business brings in each year.",
    analogy:
      "Like judging a house by its price plus the mortgage you take over, compared with the rent it collects.",
  },
  ps: {
    term: "P/S ratio",
    plain: "Price vs. sales",
    definition: "How many dollars investors pay for every $1 the company sells in a year.",
    analogy:
      "Like valuing a lemonade stand by how much lemonade it sells, before counting what the lemons cost.",
  },
  dcf: {
    term: "Discounted cash flow (DCF)",
    plain: "Fair value estimate",
    definition:
      "A way to estimate what a company is worth today by adding up the cash it is expected to make in the future.",
    analogy:
      "Like deciding what to pay for an apple tree by adding up all the apples it should grow, knowing far-off apples count for less.",
  },
  fair_value: {
    term: "Fair value",
    plain: "What it may really be worth",
    definition:
      "Our estimate of a reasonable price for one share, based on the cash the company should make.",
    analogy:
      "Like a used car's book value. The sticker price can be higher or lower than what the car is really worth.",
  },
  wacc: {
    term: "WACC (discount rate)",
    plain: "The return investors expect",
    definition:
      "The yearly return investors want for taking the risk of owning this company, used to shrink future cash into today's dollars.",
    analogy:
      "Like the interest you would want before lending money to a friend. The riskier the friend, the more you ask for.",
  },
  terminal_growth: {
    term: "Terminal growth rate",
    plain: "Long-run growth",
    definition:
      "The slow, steady growth rate we assume the company settles into many years from now.",
    analogy:
      "Like a teenager's growth spurt ending. After that, growth is slow and steady, about the pace of the whole economy.",
  },
  equity_risk_premium: {
    term: "Equity risk premium",
    plain: "Extra reward for owning stocks",
    definition:
      "The extra yearly return investors expect from stocks compared with very safe government bonds.",
    analogy:
      "Like hazard pay. A riskier job should pay more than a safe one, or nobody would take it.",
  },
  moving_average: {
    term: "Moving average",
    plain: "Average recent price",
    definition:
      "The stock's average price over the last 50 or 200 trading days, which smooths out daily jumps to show the trend.",
    analogy:
      "Like your average grade for the semester. One bad quiz does not change it much, so it shows how you are really doing.",
  },
  golden_cross: {
    term: "Golden cross / death cross",
    plain: "Trend turning point",
    definition:
      "The moment the 50-day average price moves above the 200-day average (trend turning up) or below it (trend turning down).",
    analogy:
      "Like your last month of workouts becoming faster than your yearly average. Recent form is now better than the long-run form.",
  },
  rsi: {
    term: "RSI (Relative Strength Index)",
    plain: "Recent buying pressure",
    definition:
      "A score from 0 to 100 that shows whether a stock has risen or fallen very fast lately. Above 70 is running hot, below 30 is beaten down.",
    analogy:
      "Like a car's rev counter. In the red zone the engine is working very hard and often needs to ease off.",
  },
  macd: {
    term: "MACD",
    plain: "Is the trend speeding up?",
    definition:
      "A measure that compares a short-term average price with a longer one to show whether the trend is gaining or losing speed.",
    analogy:
      "Like checking whether a runner's last lap was faster or slower than their average lap.",
  },
  support: {
    term: "Support level",
    plain: "Price floor",
    definition:
      "A price where the stock has stopped falling and bounced back several times before.",
    analogy:
      "Like a trampoline under the price. It has bounced there before, but a hard enough fall can still break through.",
  },
  good_price_zone: {
    term: "Good price zone",
    plain: "Good price zone",
    definition:
      "A range of prices that has been a better entry point in the past, based on price floors and our fair value estimate.",
    analogy: "Like waiting for a jacket you like to go on sale. Same jacket, better price.",
  },
  volatility: {
    term: "Volatility",
    plain: "How much the price jumps around",
    definition: "How big the stock's usual ups and downs are over a year.",
    analogy:
      "Like the difference between a calm lake and a choppy sea. Both can get you there, but one is a much rougher ride.",
  },
  garch: {
    term: "GARCH volatility",
    plain: "Bumpiness right now",
    definition:
      "An estimate of how jumpy the stock is at the moment, which notices that calm days and wild days tend to come in clusters.",
    analogy:
      "Like weather. A storm today makes a rough day tomorrow more likely, and calm days usually follow calm days.",
  },
  beta: {
    term: "Beta",
    plain: "Moves vs. the market",
    definition:
      "How much the stock tends to move when the overall market moves. A value of 2 means about twice as much.",
    analogy:
      "Like a small boat tied to a big ship. When the ship rocks a little, the small boat rocks a lot.",
  },
  max_drawdown: {
    term: "Maximum drawdown",
    plain: "Worst drop",
    definition: "The biggest fall from a high point to a low point over the period.",
    analogy:
      "Like the steepest hill on a hike. It tells you how hard the worst part of the trip was.",
  },
  var: {
    term: "Value at Risk (VaR)",
    plain: "A rough month in dollars",
    definition:
      "How much you could lose in a bad month, the kind that happens about 1 month in 20.",
    analogy:
      "Like a weather forecast for your money: on a stormy month, expect to be about this much lighter.",
  },
  monte_carlo: {
    term: "Monte Carlo simulation",
    plain: "Thousands of what-ifs",
    definition:
      "A method that plays out thousands of possible futures for the price, using how the stock has moved in the past.",
    analogy:
      "Like rolling dice 10,000 times to see which totals come up most often, instead of guessing one roll.",
  },
  percentile: {
    term: "Percentile",
    plain: "Where it lands among all outcomes",
    definition:
      "A marker that says what share of simulated outcomes fall below a value. The 10th percentile is lower than 9 in 10 outcomes.",
    analogy:
      "Like height in a class photo. The 90th percentile is taller than 90 out of 100 classmates.",
  },
  total_return: {
    term: "Total return",
    plain: "How much it gained or lost",
    definition:
      "The full change in your money over a period, counting both the price change and any cash payouts.",
    analogy:
      "Like a rental home. Your gain is the rise in the home's price plus all the rent you collected.",
  },
  cagr: {
    term: "CAGR",
    plain: "Average growth per year",
    definition:
      "The steady yearly growth rate that would turn the starting amount into the ending amount.",
    analogy:
      "Like your average speed on a road trip, even though you sped up and slowed down along the way.",
  },
  dca: {
    term: "Dollar-cost averaging",
    plain: "A little every month",
    definition:
      "Investing the same amount on a regular schedule, so you pick up more shares when prices are low and fewer when they are high.",
    analogy:
      "Like filling your gas tank with $20 every week. You get more gas when it is cheap and less when it is pricey.",
  },
  market_cap: {
    term: "Market capitalization",
    plain: "Company size",
    definition: "The price tag for the whole company: the share price times the number of shares.",
    analogy: "Like the price of a whole pizza, when the stock price is the price of one slice.",
  },
  revenue: {
    term: "Revenue",
    plain: "Sales",
    definition: "All the money the company takes in from customers before paying any costs.",
    analogy: "Like everything in the cash register at the end of the day, before paying the bills.",
  },
  eps: {
    term: "Earnings per share (EPS)",
    plain: "Profit per share",
    definition: "The company's yearly profit divided by its number of shares.",
    analogy: "Like splitting the profit pie evenly. This is the size of your one slice.",
  },
  free_cash_flow: {
    term: "Free cash flow",
    plain: "Real cash the business generates",
    definition:
      "The cash left over after the company pays its bills and invests in equipment and buildings.",
    analogy: "Like what is left of your paycheck after rent, food and fixing the car.",
  },
  gross_margin: {
    term: "Gross margin",
    plain: "Profit after making the product",
    definition: "The share of each sales dollar left after paying to make the product.",
    analogy:
      "Like a $5 sandwich with $2 of ingredients. You keep $3, which is 60 cents of every dollar.",
  },
  operating_margin: {
    term: "Operating margin",
    plain: "Profit from running the business",
    definition:
      "The share of each sales dollar left after paying to make the product and run the company.",
    analogy:
      "Like the sandwich shop after ingredients, wages and rent. What is left from each dollar is the operating profit.",
  },
  debt_to_equity: {
    term: "Debt-to-equity",
    plain: "Debt vs. what owners own",
    definition: "How much the company has borrowed compared with what its owners have put in.",
    analogy: "Like a mortgage compared with the part of the house you have already paid off.",
  },
  net_cash: {
    term: "Net cash",
    plain: "Cash minus debt",
    definition:
      "The cash the company has in the bank minus everything it owes. Positive means more cash than debt.",
    analogy: "Like your savings account balance minus your credit card and loan balances.",
  },
  interest_coverage: {
    term: "Interest coverage",
    plain: "Can it pay its interest?",
    definition: "How many times over the company's profit covers the interest on its debt.",
    analogy:
      "Like earning $5,000 a month with a $500 loan payment. You can cover it ten times over.",
  },
  piotroski: {
    term: "Piotroski F-score",
    plain: "Nine-point health check",
    definition:
      "A score from 0 to 9 that checks nine signs of financial strength, such as rising profits and falling debt.",
    analogy: "Like a doctor's checklist. The more boxes ticked, the healthier the patient.",
  },
  dividend: {
    term: "Dividend",
    plain: "Cash paid to shareholders",
    definition: "A share of profits the company pays out in cash to people who own its stock.",
    analogy: "Like an apple tree you own that hands you a few apples every season.",
  },
  earnings: {
    term: "Earnings report",
    plain: "Results day",
    definition:
      "A report every three months where the company shares how much it sold and how much profit it made.",
    analogy: "Like a report card. Good or bad surprises can move the price a lot that day.",
  },
  sp500: {
    term: "S&P 500",
    plain: "The overall market",
    definition:
      "A basket of about 500 of the largest U.S. companies, often used as the yardstick for the whole stock market.",
    analogy: "Like the class average. You compare one student's grade with it to see who is ahead.",
  },
  plainly_score: {
    term: "Plainly Score",
    plain: "Plainly Score",
    definition:
      "Our overall score from 0 to 100 that blends the five vital signs: price tag, business health, momentum, track record and bumpiness.",
    analogy:
      "Like a report card average. One number sums up many subjects, and you can still open each subject.",
  },
  sentiment: {
    term: "News sentiment",
    plain: "Tone of the news",
    definition: "Whether recent news about the company reads as positive, neutral or negative.",
    analogy: "Like the mood of the reviews for a restaurant this week.",
  },
  analyst_target: {
    term: "Analyst price target",
    plain: "What the pros expect",
    definition:
      "The price professional analysts think the stock could reach in about a year. They are often wrong.",
    analogy:
      "Like sports experts predicting the final score. It is an informed guess, not a promise.",
  },
  backtest: {
    term: "Backtest",
    plain: "How it would have worked before",
    definition: "A test of a method on past data to see how well it would have worked.",
    analogy: "Like trying a study plan on last year's exams to see if it would have helped.",
  },
  walk_forward: {
    term: "Walk-forward validation",
    plain: "Honest testing",
    definition:
      "A way to test a model step by step through time, where it only ever sees data from before the day it predicts.",
    analogy: "Like taking each practice quiz before you are allowed to see its answer key.",
  },
  track_record: {
    term: "Track record",
    plain: "Track record",
    definition:
      "How the stock has done over the past one to five years, compared with the overall market.",
    analogy: "Like looking at a player's stats from past seasons before picking your team.",
  },
  price_tag: {
    term: "Valuation",
    plain: "Price tag",
    definition:
      "Whether the stock looks cheap or expensive compared with what the business earns and what it may be worth.",
    analogy:
      "Like checking whether a house is priced fairly next to similar homes on the same street.",
  },
  momentum: {
    term: "Momentum",
    plain: "Momentum",
    definition: "Whether the recent price trend is helping or hurting.",
    analogy:
      "Like wind for a cyclist. A tailwind makes the ride easier and a headwind makes it harder.",
  },
  business_health: {
    term: "Fundamentals",
    plain: "Business health",
    definition:
      "How strong the company itself is: growing sales, real profits, manageable debt and cash coming in.",
    analogy: "Like a checkup at the doctor, but for a company instead of a person.",
  },
  bumpiness: {
    term: "Risk",
    plain: "Bumpiness",
    definition: "How wild the ride is: how much the price swings and how deep the drops can get.",
    analogy: "Like a road. Some are smooth highways and some are full of potholes.",
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof glossary;

export const glossaryKeys = Object.keys(glossary) as GlossaryKey[];

export function getGlossary(key: GlossaryKey): GlossaryEntry {
  return glossary[key];
}
