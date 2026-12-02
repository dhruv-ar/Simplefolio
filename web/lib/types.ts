// Shapes returned by the Plainly API (api/app/services/payloads.py).
import type { GlossaryKey } from "@/lib/glossary";
import type { Tone } from "@/lib/tone";

export interface Point {
  t: string;
  v: number;
}

export type VerdictState = "attractive" | "fair" | "wait" | "stretched";
export type VitalId = "track_record" | "price_tag" | "momentum" | "business_health" | "bumpiness";

export interface Reason {
  vital: VitalId;
  text: string;
  direction: "positive" | "negative" | "neutral";
}

export interface Verdict {
  state: VerdictState | null;
  label: string;
  tone: Tone;
  score: number | null;
  headline: string;
  reasons: Reason[];
}

export interface Zone {
  low: number;
  high: number;
  in_zone: boolean;
  text: string;
  low_52w: number;
  high_52w: number;
  price: number;
}

export type Mini =
  | { type: "sparkline"; points: Point[] }
  | { type: "gauge"; value: number; label: string }
  | { type: "trend"; direction: "up" | "flat" | "down" }
  | {
      type: "dots";
      dots: { key: string; label: string; color: "green" | "amber" | "red" | null }[];
    }
  | { type: "wave"; amplitude: number };

export interface Vital {
  id: VitalId;
  name: string;
  question: string;
  available: boolean;
  status: string | null;
  tone: Tone;
  level: number | null;
  score: number | null;
  sentence: string;
  mini: Mini | null;
}

export interface Summary {
  ticker: string;
  name: string;
  full_name: string;
  description: string | null;
  logo_url: string;
  exchange: string | null;
  kind: "stock" | "fund";
  price: number;
  change: number | null;
  change_pct: number | null;
  as_of: string | null;
  verdict: Verdict;
  zone: Zone | null;
  vitals: Vital[];
  coming_up: {
    earnings: { date: string; text: string } | null;
    dividend: { yield: number; ex_date: string | null; text: string } | null;
  };
  sparkline: number[];
  disclaimer: string;
  /** True when the data source only partly answered and some checks are missing. */
  degraded: boolean;
  notice: string | null;
}

export interface SectionChart {
  id: string;
  glossary: GlossaryKey;
  headline?: string;
  unavailable?: string;
  // Chart-specific fields; each chart component reads the ones it needs.
  [key: string]: unknown;
}
export type Sections = Record<VitalId, SectionChart[]>;

export interface PriceRange {
  points: Point[];
  start: number;
  change_pct: number;
  headline: string;
}
export interface PriceChart {
  ranges: Record<string, PriceRange>;
  markers: { t: string; label: string; kind: "earnings" | "high" }[];
  default_range: string;
}

export interface ConePoint {
  t: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}
export interface Forecast {
  available: boolean;
  message?: string;
  horizon: string;
  method: string;
  paths: number;
  start: number;
  history: Point[];
  cone: ConePoint[];
  sample_paths: number[][];
  end: { low: number; mid: number; high: number; date: string };
  prob_above: number;
  caption: string;
  note: string;
  tested: { windows: number; coverage_80: number; text: string } | null;
  analyst_targets: {
    low: number;
    mean: number;
    high: number;
    count: number | null;
    price: number;
    headline: string;
  } | null;
}

export interface Simulation {
  available: boolean;
  message?: string;
  years: number;
  dates: string[];
  per_dollar: Record<"lump" | "monthly" | "market_lump" | "market_monthly", number[]>;
  multiples: Record<"lump" | "monthly" | "market_lump" | "market_monthly", number>;
}

export type SentimentLabel = "Positive" | "Neutral" | "Negative";
export interface News {
  items: {
    title: string;
    summary: string | null;
    url: string;
    source: string;
    published_at: string;
    sentiment: SentimentLabel;
    sentiment_source: string;
  }[];
  strip: {
    prices: Point[];
    dots: { t: string; sentiment: "positive" | "neutral" | "negative"; title: string }[];
    headline: string;
  };
}

export type StatFormat = "money" | "big_money" | "multiple" | "percent" | "number";
export interface Stat {
  label: string;
  value: number;
  format: StatFormat;
  glossary: GlossaryKey | null;
}
export interface PeerRow {
  ticker: string;
  name: string;
  market_cap: number | null;
  pe: number | null;
  forward_pe: number | null;
  ps: number | null;
  growth: number | null;
  margin: number | null;
  is_self?: boolean;
}
export interface Details {
  stats: Stat[];
  multiples: {
    key: GlossaryKey;
    label: string;
    current: number | null;
    own_median: number | null;
    peer_median: number | null;
  }[];
  peers: PeerRow[];
  dcf:
    | {
        fair_value: number;
        low: number;
        high: number;
        price: number;
        assumptions: Stat[];
        sensitivity: {
          growth: number[];
          discount_rate: number[];
          values: (number | null)[][];
          headline: string;
        };
        unavailable?: undefined;
      }
    | { unavailable: string; reason: string }
    | null;
  score: {
    overall: number | null;
    parts: { id: VitalId; name: string; score: number | null; weight: number }[];
  };
  forecast_test: {
    headline: string;
    methods: {
      method: string;
      label: string;
      windows: number;
      coverage_80: number;
      coverage_50: number;
      used: boolean;
    }[];
  } | null;
  validation: {
    stocks: number;
    limits: string[];
    forecast: {
      text: string | null;
      rows: {
        horizon_days: number;
        method: string;
        label: string;
        forecasts: number;
        inside_80_range: number;
        inside_50_range: number;
      }[];
    };
    score: {
      text: string;
      period: string;
      share_of_score: number;
      rows: { months: number; high: number; middle: number; low: number; high_minus_low: number }[];
    };
    valuation: { text: string };
  } | null;
  computed_at: string;
  data_source: string;
}

export interface SearchResult {
  ticker: string;
  name: string;
  exchange: string;
  kind: string;
}

export interface WatchRow {
  ticker: string;
  name: string;
  price: number;
  change_pct: number | null;
  sparkline: number[];
  verdict: { state: VerdictState | null; label: string; tone: Tone; score: number | null };
}

export interface Comparison {
  stocks: {
    ticker: string;
    name: string;
    price: number;
    verdict: { state: VerdictState | null; label: string | null; tone: Tone; score: number | null };
    vitals: Record<VitalId, { status: string; tone: Tone; level: number } | null>;
    return_1y: number | null;
    volatility: number | null;
  }[];
  rows: { id: VitalId; name: string }[];
  overlay: {
    series: { ticker: string; name: string; points: Point[]; end: number }[];
    headline: string;
  };
  scatter: { points: { label: string; x: number; y: number }[]; caption: string };
  takeaway: string;
}
