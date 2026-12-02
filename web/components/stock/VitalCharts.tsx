"use client";

import { useState } from "react";
import {
  BarSeries,
  ChartFrame,
  CompareBars,
  Histogram,
  MonthHeatmap,
  PriceLine,
  RangeBar,
  RsiMeter,
  ShrinkBar,
  StackedPair,
  TimeRangePills,
  type PriceLineMarker,
} from "@/components/charts";
import { Card, Segmented } from "@/components/ui";
import { formatCompactMoney, formatMoney, formatMultiple, formatPct } from "@/lib/format";
import type { Point, PriceChart, SectionChart, VitalId } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ChartSkeleton, ErrorNote, Unavailable } from "./shared";

const pct0 = (v: number) => formatPct(v, { digits: 0 });
const dollars = (v: number) => formatMoney(v, { cents: false });

/* ------------------------------------------------------------ main price chart */
export function PriceChartBlock({ ticker, name }: { ticker: string; name: string }) {
  const { data, error, loading, retry } = useApi<PriceChart>(`stock/${ticker}/price`);
  const [range, setRange] = useState<string | null>(null);
  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (loading || !data) return <ChartSkeleton height={260} />;
  const keys = Object.keys(data.ranges);
  const active = range && data.ranges[range] ? range : data.default_range;
  const r = data.ranges[active];
  const first = r.points[0]?.t ?? "";
  const markers: PriceLineMarker[] = data.markers
    .filter((m) => m.t >= first)
    .map((m) => ({ t: m.t, label: m.label, kind: m.kind }));
  return (
    <ChartFrame
      headline={r.headline}
      actions={<TimeRangePills value={active} onChange={setRange} ranges={keys} />}
      explain="total_return"
      explainText="Drag across the chart to see the price on any day. The dotted line marks where the period started."
    >
      <PriceLine
        data={r.points}
        markers={markers}
        label={name}
        restLabel="Today"
        ariaLabel={`${name} share price`}
        description={r.headline}
      />
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ track record */
type Version = { stock: Point[]; market: Point[]; headline: string };

function VsMarket({ c, name }: { c: SectionChart; name: string }) {
  const versions = c.versions as Record<string, Version>;
  const keys = Object.keys(versions);
  const [key, setKey] = useState(keys[0]);
  const v = versions[key] ?? versions[keys[0]];
  return (
    <ChartFrame
      headline={v.headline}
      explain="sp500"
      actions={
        keys.length > 1 ? (
          <TimeRangePills value={key} onChange={setKey} ranges={keys} ariaLabel="Time span" />
        ) : undefined
      }
    >
      <PriceLine
        data={v.stock}
        comparison={{ data: v.market, label: "S&P 500" }}
        label={name}
        formatValue={dollars}
        restLabel="Today"
        ariaLabel={`$1,000 in ${name} compared with the S&P 500`}
        description={v.headline}
      />
    </ChartFrame>
  );
}

function Track({ c, name }: { c: SectionChart; name: string }) {
  if (c.id === "vs_market") return <VsMarket c={c} name={name} />;
  if (c.id === "monthly_returns") {
    const months = (c.months as { month: string; value: number }[]).slice(-12);
    return (
      <ChartFrame headline={c.headline!} explain="total_return">
        <MonthHeatmap data={months} ariaLabel={`${name} monthly returns`} />
      </ChartFrame>
    );
  }
  if (c.id === "drawdown") {
    return (
      <ChartFrame headline={c.headline!} explain="max_drawdown">
        <PriceLine
          data={c.points as Point[]}
          tone="negative"
          area
          areaBase={0}
          baseline={false}
          formatValue={pct0}
          showChange={false}
          restLabel="Below its peak today"
          height={200}
          ariaLabel={`How far ${name} has been below its earlier peak`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  return null;
}

/* --------------------------------------------------------------------- price tag */
type PeerMetric = {
  label: string;
  format: "multiple" | "percent";
  headline: string;
  rows: { ticker: string; name: string; value: number | null; is_self: boolean }[];
};

function Peers({ c }: { c: SectionChart }) {
  const metrics = c.metrics as Record<string, PeerMetric>;
  const keys = Object.keys(metrics);
  const [key, setKey] = useState(keys[0]);
  const m = metrics[key] ?? metrics[keys[0]];
  return (
    <ChartFrame
      headline={m.headline}
      explain={key === "pe" ? "pe" : key === "growth" ? "revenue" : "operating_margin"}
      actions={
        keys.length > 1 ? (
          <Segmented
            ariaLabel="What to compare"
            size="sm"
            value={key}
            onChange={setKey}
            options={keys.map((k) => ({ value: k, label: metrics[k].label }))}
          />
        ) : undefined
      }
    >
      <CompareBars
        data={m.rows.map((r) => ({ label: r.name, value: r.value, highlight: r.is_self }))}
        format={m.format === "multiple" ? formatMultiple : pct0}
        ariaLabel={`${m.label} compared with similar companies`}
      />
    </ChartFrame>
  );
}

function PriceTag({ c, name }: { c: SectionChart; name: string }) {
  if (c.id === "fair_value") {
    if (c.unavailable) return <Unavailable>{c.unavailable}</Unavailable>;
    const price = c.price as number;
    const fair = c.fair_value as number;
    const low = Math.min(c.low as number, fair);
    const high = Math.max(c.high as number, fair);
    const premium = c.premium as number;
    const extreme = premium > 2 || premium < -2 / 3;
    return (
      <ChartFrame headline={c.headline!} explain="fair_value">
        {!extreme ? (
          <p className="tabular text-ink mb-4 text-[34px] leading-none font-bold tracking-tight">
            {pct0(Math.abs(premium))}{" "}
            <span className="text-ink-2 text-[17px] font-medium tracking-normal">
              {premium >= 0 ? "above" : "below"} our estimate
            </span>
          </p>
        ) : null}
        <RangeBar
          min={Math.min(low, price) * 0.9}
          max={Math.max(high, price) * 1.08}
          showEndValues={false}
          zones={[{ from: low, to: high, label: "Our estimate, give or take", tone: "accent" }]}
          markers={[
            { value: fair, label: "Our estimate", tone: "accent" },
            { value: price, label: "Today", tone: premium > 0.15 ? "caution" : "positive" },
          ]}
          ariaLabel={`${name}'s price compared with our estimate of what it is worth`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "pe_history") {
    const band = c.band as { low: number; high: number };
    return (
      <ChartFrame
        headline={c.headline!}
        explain="pe"
        footnote={
          c.capped_at
            ? `Readings above ${formatMultiple(c.capped_at as number)} are shown as ${formatMultiple(c.capped_at as number)}. They mean profits were briefly very small.`
            : undefined
        }
      >
        <PriceLine
          data={c.points as Point[]}
          tone="accent"
          band={{ from: band.low, to: band.high, label: "Usual range", tone: "neutral" }}
          baseline={false}
          formatValue={formatMultiple}
          showChange={false}
          restLabel="Price vs. profits today"
          height={200}
          ariaLabel={`${name}'s price compared with its profits over time`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "peers") return <Peers c={c} />;
  return null;
}

/* ---------------------------------------------------------------------- momentum */
function Momentum({ c, name }: { c: SectionChart; name: string }) {
  if (c.id === "trend") {
    const zone = c.zone as { low: number; high: number } | null;
    const crosses = c.crossovers as { t: string; label: string }[];
    return (
      <ChartFrame headline={c.headline!} explain="moving_average">
        <PriceLine
          data={c.price as Point[]}
          overlays={[
            { data: c.sma50 as Point[], label: "50-day average", tone: "accent" },
            { data: c.sma200 as Point[], label: "200-day average", dashed: true },
          ]}
          height={260}
          band={
            zone
              ? { from: zone.low, to: zone.high, label: "Good price zone", tone: "positive" }
              : undefined
          }
          markers={crosses.map((x) => ({ t: x.t, label: x.label, kind: "cross" as const }))}
          baseline={false}
          label={name}
          restLabel="Today"
          showChange={false}
          ariaLabel={`${name} price with its 50-day and 200-day averages`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "rsi") {
    return (
      <ChartFrame headline={c.headline!} explain="rsi">
        <RsiMeter value={c.value as number} />
      </ChartFrame>
    );
  }
  return null;
}

/* --------------------------------------------------------------- business health */
function Health({ c, name }: { c: SectionChart; name: string }) {
  if (c.id === "revenue_profit") {
    const bars = c.bars as {
      label: string;
      revenue: number;
      profit: number | null;
      growth: number | null;
    }[];
    return (
      <ChartFrame headline={c.headline!} explain="revenue">
        <BarSeries
          data={bars.map((b) => ({
            label: b.label,
            value: b.revenue,
            overlay: b.profit ?? undefined,
            note: b.growth !== null ? formatPct(b.growth, { digits: 0, sign: true }) : undefined,
          }))}
          tone="accent"
          overlayTone="positive"
          valueLabel="Sales"
          overlayLabel="Profit"
          format={formatCompactMoney}
          ariaLabel={`${name} yearly sales and profit`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "margins") {
    const years = c.years as { label: string; gross: number | null; operating: number | null }[];
    const series = (key: "gross" | "operating"): Point[] =>
      years
        .filter((y) => y[key] !== null)
        .map((y) => ({ t: `${y.label}-12-31`, v: y[key] as number }));
    const operating = series("operating");
    if (operating.length < 2) return null;
    const gross = series("gross");
    return (
      <ChartFrame headline={c.headline!} explain="operating_margin">
        <PriceLine
          data={operating}
          tone="positive"
          overlays={
            gross.length >= 2
              ? [{ data: gross, label: "Before running costs", tone: "neutral" }]
              : undefined
          }
          baseline={false}
          label="Kept as profit"
          formatValue={pct0}
          formatDate={(t) => t.slice(0, 4)}
          showChange={false}
          restLabel="Kept as profit, latest year"
          height={200}
          ariaLabel={`${name} profit margins by year`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "debt_cash") {
    return (
      <ChartFrame headline={c.headline!} explain="net_cash">
        <StackedPair
          left={{
            label: "Cash",
            parts: [{ label: "Cash and savings", value: c.cash as number }],
            tone: "positive",
          }}
          right={{
            label: "Debt",
            parts: [{ label: "Money owed", value: c.debt as number }],
            tone: "negative",
          }}
          format={formatCompactMoney}
          ariaLabel={`${name} cash compared with debt`}
        />
      </ChartFrame>
    );
  }
  if (c.id === "free_cash_flow") {
    const bars = c.bars as { label: string; value: number }[];
    return (
      <ChartFrame headline={c.headline!} caption={c.label as string} explain="free_cash_flow">
        <BarSeries
          data={bars}
          tone="sign"
          format={formatCompactMoney}
          ariaLabel={`${name} yearly spare cash`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  return null;
}

/* --------------------------------------------------------------------- bumpiness */
function Bumpiness({ c, name }: { c: SectionChart; name: string }) {
  if (c.id === "daily_moves") {
    return (
      <ChartFrame
        headline={c.headline!}
        caption="How big its daily moves usually are"
        explain="volatility"
      >
        <Histogram
          bins={c.bins as { x: number; stock: number; market: number }[]}
          stockLabel={name}
          marketLabel="S&P 500"
          tone="caution"
          format={(x) => formatPct(x, { digits: 0, sign: true })}
          ariaLabel={`Sizes of ${name}'s daily moves compared with the S&P 500`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "volatility") {
    return (
      <ChartFrame headline={c.headline!} explain="garch">
        <PriceLine
          data={c.points as Point[]}
          tone="caution"
          baseline={false}
          referenceLine={{ value: c.usual as number, label: "Usual level", tone: "neutral" }}
          formatValue={pct0}
          restLabel="Yearly swing today"
          showChange={false}
          height={200}
          ariaLabel={`How bumpy ${name} is now compared with usual`}
          description={c.headline}
        />
      </ChartFrame>
    );
  }
  if (c.id === "worst_case") {
    return (
      <ChartFrame
        headline={c.headline!}
        footnote={c.note as string}
        explain="var"
        expandable={false}
      >
        <ShrinkBar
          from={c.amount as number}
          to={c.remaining as number}
          format={dollars}
          tone="caution"
        />
      </ChartFrame>
    );
  }
  return null;
}

const renderers: Record<VitalId, (p: { c: SectionChart; name: string }) => React.ReactNode> = {
  track_record: Track,
  price_tag: PriceTag,
  momentum: Momentum,
  business_health: Health,
  bumpiness: Bumpiness,
};
// Charts that read better side by side on wide screens.
const half = new Set(["monthly_returns", "rsi", "debt_cash", "worst_case"]);

/** Every chart for one vital sign, each in its own card under its own headline. */
export function VitalCharts({
  vital,
  charts,
  ticker,
  name,
}: {
  vital: VitalId;
  charts: SectionChart[];
  ticker: string;
  name: string;
}) {
  const Render = renderers[vital];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {vital === "track_record" ? (
        <Card className="sm:col-span-2">
          <PriceChartBlock ticker={ticker} name={name} />
        </Card>
      ) : null}
      {charts.map((c) => (
        <Card key={c.id} className={half.has(c.id) ? "" : "sm:col-span-2"}>
          <Render c={c} name={name} />
        </Card>
      ))}
    </div>
  );
}
