/**
 * Deterministic sample data for the /design/charts review page.
 * No network and no clock: everything is generated from fixed seeds and a
 * fixed "today", so the page renders the same on every build.
 * The numbers are made up. They only need to look realistic.
 */
import type { ForecastPoint } from "@/components/charts/ForecastCone";
import type { SeriesPoint } from "@/components/charts/internal";

const TODAY = Date.UTC(2026, 10, 24); // 2026-11-24
const DAY = 86_400_000;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  return () => {
    const u = Math.max(1e-9, rand());
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The last `n` weekdays ending today, oldest first. */
function tradingDays(n: number, end = TODAY): string[] {
  const out: string[] = [];
  let ms = end;
  while (out.length < n) {
    const dow = new Date(ms).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(iso(ms));
    ms -= DAY;
  }
  return out.reverse();
}

/** The next `n` weekdays after today, oldest first. */
function futureDays(n: number, start = TODAY): string[] {
  const out: string[] = [];
  let ms = start + DAY;
  while (out.length < n) {
    const dow = new Date(ms).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(iso(ms));
    ms += DAY;
  }
  return out;
}

function walk(opts: {
  seed: number;
  days: number;
  end: number;
  drift: number; // yearly
  vol: number; // yearly
  shocks?: Array<{ at: number; size: number }>; // at = fraction through the series
}): { series: SeriesPoint[]; returns: number[] } {
  const g = gaussian(mulberry32(opts.seed));
  const dates = tradingDays(opts.days);
  const mu = opts.drift / 252;
  const sd = opts.vol / Math.sqrt(252);
  const rets: number[] = [];
  for (let i = 0; i < dates.length; i++) {
    let r = mu - 0.5 * sd * sd + sd * g();
    for (const s of opts.shocks ?? []) {
      if (i === Math.round(s.at * (dates.length - 1))) r += s.size;
    }
    rets.push(r);
  }
  const total = rets.reduce((a, b) => a + b, 0);
  let level = opts.end / Math.exp(total);
  const series = dates.map((t, i) => {
    level *= Math.exp(rets[i]);
    return { t, v: Math.round(level * 100) / 100 };
  });
  return { series, returns: rets.map((r) => Math.exp(r) - 1) };
}

const FIVE_Y = 1260;

const stock = walk({
  seed: 364,
  days: FIVE_Y,
  end: 155.38,
  drift: 0.42,
  vol: 0.44,
  shocks: [
    { at: 0.22, size: -0.09 },
    { at: 0.47, size: 0.14 },
    { at: 0.71, size: 0.1 },
    { at: 0.9, size: -0.08 },
  ],
});
const market = walk({ seed: 22, days: FIVE_Y, end: 6890, drift: 0.11, vol: 0.15 });

export const sampleName = "NVIDIA";
export const sampleTicker = "NVDA";
export const sampleToday = iso(TODAY);
export const price5y = stock.series;
export const spy5y = market.series;

export const rangeDays = {
  "1W": 5,
  "1M": 21,
  "6M": 126,
  "1Y": 252,
  "5Y": FIVE_Y,
  All: FIVE_Y,
} as const;
export type SampleRange = keyof typeof rangeDays;

export function sliceRange(series: SeriesPoint[], range: SampleRange): SeriesPoint[] {
  return series.slice(-rangeDays[range]);
}

export function movingAverage(series: SeriesPoint[], window: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i].v;
    if (i >= window) sum -= series[i - window].v;
    if (i >= window - 1) out.push({ t: series[i].t, v: Math.round((sum / window) * 100) / 100 });
  }
  return out;
}

export function normalize(series: SeriesPoint[], start = 1000): SeriesPoint[] {
  const base = series[0]?.v || 1;
  return series.map((p) => ({ t: p.t, v: Math.round((p.v / base) * start * 100) / 100 }));
}

export const price1y = sliceRange(price5y, "1Y");
export const spy1y = sliceRange(spy5y, "1Y");
export const ma50 = movingAverage(price5y, 50).slice(-252);
export const ma200 = movingAverage(price5y, 200).slice(-252);

function indexOfExtreme(series: SeriesPoint[], kind: "max" | "min"): number {
  let idx = 0;
  series.forEach((p, i) => {
    if (kind === "max" ? p.v > series[idx].v : p.v < series[idx].v) idx = i;
  });
  return idx;
}

export const high1y = price1y[indexOfExtreme(price1y, "max")];
export const low1y = price1y[indexOfExtreme(price1y, "min")];
export const earningsDays = [price1y[62], price1y[125], price1y[188], price1y[246]].map((p) => p.t);

/** Where the 50-day average crossed the 200-day average over the past year. */
export const crossovers = (() => {
  const out: Array<{ t: string; up: boolean }> = [];
  for (let i = 1; i < ma50.length; i++) {
    const prev = ma50[i - 1].v - ma200[i - 1].v;
    const cur = ma50[i].v - ma200[i].v;
    if (prev <= 0 && cur > 0) out.push({ t: ma50[i].t, up: true });
    if (prev >= 0 && cur < 0) out.push({ t: ma50[i].t, up: false });
  }
  return out;
})();

/** Month-end returns for the whole series. */
export function monthlyReturns(series: SeriesPoint[]): Array<{ month: string; value: number }> {
  const lastOfMonth = new Map<string, number>();
  series.forEach((p) => lastOfMonth.set(p.t.slice(0, 7), p.v));
  const months = Array.from(lastOfMonth.keys());
  const out: Array<{ month: string; value: number }> = [];
  for (let i = 1; i < months.length; i++) {
    const prev = lastOfMonth.get(months[i - 1])!;
    out.push({ month: months[i], value: lastOfMonth.get(months[i])! / prev - 1 });
  }
  return out;
}

export const monthly5y = monthlyReturns(price5y);
export const monthly12 = monthly5y.slice(-12);

export function drawdown(series: SeriesPoint[]): SeriesPoint[] {
  let peak = -Infinity;
  return series.map((p) => {
    peak = Math.max(peak, p.v);
    return { t: p.t, v: p.v / peak - 1 };
  });
}

export const drawdown5y = drawdown(price5y);
export const worstDrawdown = drawdown5y[indexOfExtreme(drawdown5y, "min")];

/* ---- Forecast ------------------------------------------------------------- */

const Z = { p10: -1.2816, p25: -0.6745, p50: 0, p75: 0.6745, p90: 1.2816 };

export function forecast(days: number, vol = 0.44, drift = 0.14): ForecastPoint[] {
  const s0 = price5y[price5y.length - 1].v;
  return futureDays(days).map((t, i) => {
    const yrs = (i + 1) / 252;
    const at = (z: number) =>
      Math.round(s0 * Math.exp((drift - 0.5 * vol * vol) * yrs + vol * Math.sqrt(yrs) * z) * 100) /
      100;
    return { t, p10: at(Z.p10), p25: at(Z.p25), p50: at(Z.p50), p75: at(Z.p75), p90: at(Z.p90) };
  });
}

export function samplePaths(days: number, count = 20, vol = 0.44, drift = 0.14): number[][] {
  const g = gaussian(mulberry32(77));
  const s0 = price5y[price5y.length - 1].v;
  const sd = vol / Math.sqrt(252);
  return Array.from({ length: count }, () => {
    let level = s0;
    return Array.from({ length: days }, () => {
      level *= Math.exp(drift / 252 - 0.5 * sd * sd + sd * g());
      return Math.round(level * 100) / 100;
    });
  });
}

export const horizons = { "1 month": 21, "3 months": 63, "1 year": 252 } as const;
export type SampleHorizon = keyof typeof horizons;

/* ---- Valuation ------------------------------------------------------------ */

export const fairValue = { low: 118, mid: 136, high: 158 };
export const week52 = {
  low: low1y.v,
  high: high1y.v,
  zone: { from: Math.round(low1y.v * 1.03), to: Math.round(low1y.v * 1.14) },
};
export const analystTargets = { low: 130, mean: 196, high: 262 };

export const peHistory: SeriesPoint[] = (() => {
  const g = gaussian(mulberry32(5));
  let v = 46;
  return price5y
    .filter((_, i) => i % 5 === 0)
    .map((p, i, arr) => {
      v += (38 - v) * 0.03 + g() * 1.6;
      const fade = i / arr.length;
      return {
        t: p.t,
        v:
          Math.round(Math.max(14, v * (1 - 0.25 * fade) + (i > arr.length * 0.8 ? 6 : 0)) * 10) /
          10,
      };
    });
})();
export const peBand = { from: 28, to: 41 };

export const peers = {
  "Price vs. profits": [
    { label: "NVIDIA", value: 38.4, highlight: true },
    { label: "AMD", value: 44.1 },
    { label: "Broadcom", value: 35.2 },
    { label: "Intel", value: null as number | null },
    { label: "Qualcomm", value: 16.8 },
  ],
  Growth: [
    { label: "NVIDIA", value: 0.62, highlight: true },
    { label: "AMD", value: 0.24 },
    { label: "Broadcom", value: 0.31 },
    { label: "Intel", value: -0.04 as number | null },
    { label: "Qualcomm", value: 0.09 },
  ],
  "Profit margin": [
    { label: "NVIDIA", value: 0.55, highlight: true },
    { label: "AMD", value: 0.12 },
    { label: "Broadcom", value: 0.38 },
    { label: "Intel", value: -0.03 as number | null },
    { label: "Qualcomm", value: 0.26 },
  ],
} as const;
export type PeerMetric = keyof typeof peers;

export const dcfTable = {
  rowLabels: ["8%", "9%", "10%", "11%", "12%"],
  colLabels: ["10%", "15%", "20%", "25%", "30%"],
  values: [
    [141, 162, 187, 215, 248],
    [124, 142, 163, 187, 215],
    [110, 126, 136, 165, 189],
    [99, 113, 129, 147, 168],
    [90, 102, 116, 132, 150],
  ],
  highlight: { row: 2, col: 2 },
};

/* ---- Business health ------------------------------------------------------ */

export const revenueBars = [
  { label: "2022", value: 26.9e9, overlay: 9.8e9, note: "+61%" },
  { label: "2023", value: 27.0e9, overlay: 4.4e9, note: "0%" },
  { label: "2024", value: 60.9e9, overlay: 29.8e9, note: "+126%" },
  { label: "2025", value: 130.5e9, overlay: 72.9e9, note: "+114%" },
  { label: "2026", value: 211.4e9, overlay: 116.2e9, note: "+62%" },
];

const quarter = (year: number, q: number) => iso(Date.UTC(year, q * 3 - 1, 28));
export const grossMargin: SeriesPoint[] = [
  0.648, 0.651, 0.634, 0.565, 0.536, 0.633, 0.646, 0.701, 0.74, 0.76, 0.784, 0.751, 0.746, 0.73,
  0.735, 0.724, 0.741, 0.752, 0.748, 0.749,
].map((v, i) => ({ t: quarter(2022 + Math.floor(i / 4), (i % 4) + 1), v }));
export const operatingMargin: SeriesPoint[] = [
  0.372, 0.378, 0.225, 0.074, 0.101, 0.209, 0.298, 0.503, 0.574, 0.616, 0.648, 0.621, 0.624, 0.609,
  0.618, 0.602, 0.631, 0.652, 0.655, 0.661,
].map((v, i) => ({ t: quarter(2022 + Math.floor(i / 4), (i % 4) + 1), v }));

export const cashVsDebt = {
  cash: [
    { label: "Cash", value: 15.2e9 },
    { label: "Investments", value: 82.5e9 },
  ],
  debt: [
    { label: "Long-term debt", value: 32.4e9 },
    { label: "Due within a year", value: 5.7e9 },
  ],
};

export const fcfBars = [
  { label: "2021", value: 4.7e9 },
  { label: "2022", value: 8.1e9 },
  { label: "2023", value: 3.8e9 },
  { label: "2024", value: 27.0e9 },
  { label: "2025", value: 60.9e9 },
  { label: "2026", value: 99.2e9 },
];

export const quarterlyEpsSurprise = [
  { label: "Q1", value: -0.4 },
  { label: "Q2", value: 0.6 },
  { label: "Q3", value: 1.1 },
  { label: "Q4", value: -0.2 },
  { label: "Q1", value: 0.9 },
  { label: "Q2", value: 1.4 },
].map((d, i) => ({ ...d, label: `${d.label} '${i < 4 ? "25" : "26"}` }));

/* ---- Bumpiness ------------------------------------------------------------ */

function density(sd: number): (x: number) => number {
  return (x) => Math.exp(-0.5 * (x / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
}
export const dailyMoveBins = (() => {
  const s = density(0.029);
  const m = density(0.0102);
  const out: Array<{ x: number; stock: number; market: number }> = [];
  for (let i = -32; i <= 32; i++) {
    const x = i * 0.0025;
    out.push({ x, stock: s(x), market: m(x) });
  }
  return out;
})();

export const garchVol: SeriesPoint[] = (() => {
  const g = gaussian(mulberry32(41));
  let v = 0.42;
  return price5y
    .filter((_, i) => i % 3 === 0)
    .slice(-170)
    .map((p, i) => {
      v += (0.44 - v) * 0.05 + g() * 0.018 + (i === 60 ? 0.2 : 0) + (i === 140 ? 0.12 : 0);
      v = Math.max(0.22, v);
      return { t: p.t, v: Math.round(v * 1000) / 1000 };
    });
})();
export const garchLongRun = 0.44;

export const valueAtRisk = { from: 1000, to: 862 };

/* ---- What if I had invested ----------------------------------------------- */

export function whatIf(amount: number, years: number) {
  const days = Math.min(FIVE_Y, years * 252);
  const s = price5y.slice(-days);
  const m = spy5y.slice(-days);
  const lump = s.map((p) => ({ t: p.t, v: Math.round((amount * p.v) / s[0].v) }));
  const spLump = m.map((p) => ({ t: p.t, v: Math.round((amount * p.v) / m[0].v) }));
  const months = Math.max(1, Math.round(days / 21));
  const per = amount / months;
  let shares = 0;
  let invested = 0;
  const dca = s.map((p, i) => {
    if (i % 21 === 0 && invested < amount - 0.01) {
      shares += per / p.v;
      invested += per;
    }
    return { t: p.t, v: Math.round(shares * p.v + (amount - invested)) };
  });
  return { lump, dca, market: spLump };
}

/* ---- News ----------------------------------------------------------------- */

export const price30d = price5y.slice(-22);
export const newsItems = [
  { t: price30d[2].t, sentiment: "positive" as const, title: "New data center orders announced" },
  { t: price30d[5].t, sentiment: "neutral" as const, title: "Analyst day scheduled for December" },
  { t: price30d[9].t, sentiment: "negative" as const, title: "Export rules could slow some sales" },
  { t: price30d[9].t, sentiment: "neutral" as const, title: "Supplier reports steady demand" },
  {
    t: price30d[14].t,
    sentiment: "positive" as const,
    title: "Quarterly results beat expectations",
  },
  { t: price30d[17].t, sentiment: "negative" as const, title: "Shares slip after a strong run" },
  { t: price30d[20].t, sentiment: "positive" as const, title: "Partnership expands into robotics" },
];

/* ---- Compare -------------------------------------------------------------- */

const amd = walk({ seed: 18, days: 252, end: 214.2, drift: 0.22, vol: 0.5 });
const msft = walk({ seed: 22, days: 252, end: 512.6, drift: 0.14, vol: 0.22 });
export const compareSeries = {
  NVDA: normalize(price1y),
  AMD: normalize(amd.series),
  MSFT: normalize(msft.series),
};
export const riskReturn = [
  { label: "NVDA", x: 0.46, y: compareSeries.NVDA[251].v / 1000 - 1, tone: "accent" as const },
  { label: "AMD", x: 0.5, y: compareSeries.AMD[251].v / 1000 - 1, tone: "neutral" as const },
  { label: "MSFT", x: 0.22, y: compareSeries.MSFT[251].v / 1000 - 1, tone: "neutral" as const },
];

export const watchlist = [
  {
    ticker: "NVDA",
    name: "NVIDIA",
    series: price5y.slice(-30).map((p) => p.v),
    price: 155.38,
    change: -0.0586,
  },
  {
    ticker: "AMD",
    name: "AMD",
    series: amd.series.slice(-30).map((p) => p.v),
    price: 214.2,
    change: 0.0124,
  },
  {
    ticker: "MSFT",
    name: "Microsoft",
    series: msft.series.slice(-30).map((p) => p.v),
    price: 512.6,
    change: 0.0031,
  },
];
