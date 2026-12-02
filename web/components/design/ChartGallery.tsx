"use client";

import { useMemo, useState } from "react";
import {
  BarSeries,
  ChartFrame,
  CompareBars,
  ForecastCone,
  Gauge,
  HealthDots,
  Histogram,
  MonthHeatmap,
  PriceLine,
  RangeBar,
  RsiMeter,
  Scatter,
  ScoreRing,
  SentimentStrip,
  ShrinkBar,
  Sparkline,
  SplitBar,
  StackedPair,
  TableHeatmap,
  TimeRangePills,
  TrendArrow,
  Wave,
  type PriceLineMarker,
} from "@/components/charts";
import {
  Card,
  CountUp,
  Expander,
  InfoTip,
  Reveal,
  Segmented,
  Skeleton,
  SkeletonText,
  StatusPill,
} from "@/components/ui";
import {
  formatCompactMoney,
  formatDate,
  formatMoney,
  formatMonthLong,
  formatMonthYear,
  formatMultiple,
  formatPct,
} from "@/lib/format";
import * as sample from "@/lib/sample-data";
import type { Tone } from "@/lib/tone";

const name = sample.sampleName;

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <Reveal as="section" className="mt-16 first:mt-0">
      <p className="eyebrow">{title}</p>
      {note ? <p className="text-ink-2 text-small mt-1 max-w-[60ch]">{note}</p> : null}
      <div className="mt-4 grid gap-4 sm:gap-5">{children}</div>
    </Reveal>
  );
}

function Two({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:gap-5 md:grid-cols-2">{children}</div>;
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-ink-3 text-caption mb-3 font-medium">{children}</p>;
}

export function ChartGallery() {
  const [range, setRange] = useState<sample.SampleRange>("1Y");
  const [horizon, setHorizon] = useState<sample.SampleHorizon>("3 months");
  const [peerMetric, setPeerMetric] = useState<sample.PeerMetric>("Price vs. profits");
  const [mode, setMode] = useState<"lump" | "dca">("lump");
  const [segDemo, setSegDemo] = useState("b");

  const last = sample.price5y[sample.price5y.length - 1];

  /* Track record ------------------------------------------------------------ */
  const main = useMemo(() => sample.sliceRange(sample.price5y, range), [range]);
  const mainChange = main[main.length - 1].v / main[0].v - 1;
  const rangeWords: Record<sample.SampleRange, string> = {
    "1W": "this week",
    "1M": "this month",
    "6M": "over the past 6 months",
    "1Y": "over the past year",
    "5Y": "over the past 5 years",
    All: "since we started tracking it",
  };
  const mainMarkers = useMemo<PriceLineMarker[]>(() => {
    const inRange = (t: string) => t >= main[0].t && t <= main[main.length - 1].t;
    let hi = main[0];
    main.forEach((p) => {
      if (p.v > hi.v) hi = p;
    });
    const out: PriceLineMarker[] = [
      {
        t: hi.t,
        label: range === "5Y" || range === "All" ? "All-time high" : "High",
        kind: "high",
      },
    ];
    if (range === "6M" || range === "1Y") {
      sample.earningsDays
        .filter(inRange)
        .forEach((t) => out.push({ t, label: "Earnings", kind: "earnings" }));
    }
    return out;
  }, [main, range]);

  const you = sample.normalize(sample.price1y);
  const mkt = sample.normalize(sample.spy1y);
  const gap = you[you.length - 1].v / mkt[mkt.length - 1].v - 1;
  const upMonths = sample.monthly12.filter((m) => m.value > 0).length;

  /* Forecast ---------------------------------------------------------------- */
  const days = sample.horizons[horizon];
  const fc = useMemo(() => sample.forecast(days), [days]);
  const paths = useMemo(() => sample.samplePaths(days), [days]);
  const fcEnd = fc[fc.length - 1];
  const historyForCone =
    horizon === "1 year"
      ? sample.price1y
      : sample.price1y.slice(horizon === "1 month" ? -126 : -252);
  const pUp = horizon === "1 month" ? 0.52 : horizon === "3 months" ? 0.54 : 0.58;

  /* What if ----------------------------------------------------------------- */
  const wi = useMemo(() => sample.whatIf(1000, 2), []);
  const wiEnd = {
    lump: wi.lump[wi.lump.length - 1].v,
    dca: wi.dca[wi.dca.length - 1].v,
    market: wi.market[wi.market.length - 1].v,
  };

  const m50 = sample.ma50[sample.ma50.length - 1].v;
  const m200 = sample.ma200[sample.ma200.length - 1].v;
  const trendHeadline =
    last.v > m50 && last.v > m200
      ? "The price is above both of its average lines, so the trend is helping."
      : last.v < m50 && last.v < m200
        ? "The price is below both of its average lines, so the trend is not helping."
        : "The price sits between its two average lines, so the trend is mixed.";
  const compareLeader = (
    Object.entries(sample.compareSeries) as Array<[string, { v: number }[]]>
  ).reduce((best, cur) =>
    cur[1][cur[1].length - 1].v > best[1][best[1].length - 1].v ? cur : best,
  )[0];

  const peerFmt: Record<sample.PeerMetric, (v: number) => string> = {
    "Price vs. profits": formatMultiple,
    Growth: (v) => formatPct(v, { sign: true, digits: 0 }),
    "Profit margin": (v) => formatPct(v, { digits: 0 }),
  };
  const peerHeadline: Record<sample.PeerMetric, string> = {
    "Price vs. profits": `Investors pay about $38 for every $1 ${name} earns, close to its rivals.`,
    Growth: `${name} is growing faster than every rival here.`,
    "Profit margin": `${name} keeps more of each sales dollar than its rivals.`,
  };

  const verdicts: Array<{ tone: Tone; label: string }> = [
    { tone: "positive", label: "Looks attractive" },
    { tone: "fair", label: "Fair, consider buying gradually" },
    { tone: "caution", label: "Wait for a better price" },
    { tone: "negative", label: "Stretched, higher risk right now" },
  ];

  return (
    <div className="py-10 sm:py-14">
      <header>
        <p className="eyebrow">Design review</p>
        <h1 className="headline-1 mt-2">Chart kit</h1>
        <p className="text-ink-2 mt-3 max-w-[58ch]">
          Every chart and building block in one place, drawn with made-up sample data. Each chart
          leads with a plain sentence. Tap a chart to open it full screen.
        </p>
      </header>

      <div className="mt-12">
        {/* ------------------------------------------------------------------ */}
        <Section
          title="Building blocks"
          note="Cards, status pills, tooltips, controls and loading states."
        >
          <Card>
            <Label>Verdict pills</Label>
            <div className="flex flex-wrap gap-2">
              {verdicts.map((v) => (
                <StatusPill key={v.label} tone={v.tone} size="lg">
                  {v.label}
                </StatusPill>
              ))}
            </div>
            <Label>
              <span className="mt-6 block">Status words</span>
            </Label>
            <div className="flex flex-wrap gap-2">
              <StatusPill tone="positive">Strong</StatusPill>
              <StatusPill tone="fair">Good</StatusPill>
              <StatusPill tone="caution">Mixed</StatusPill>
              <StatusPill tone="negative">Weak</StatusPill>
              <StatusPill tone="neutral" size="sm">
                Neutral
              </StatusPill>
              <StatusPill tone="accent" size="sm">
                Your scenario
              </StatusPill>
            </div>
          </Card>
          <Two>
            <Card>
              <Label>Glossary tooltip (hover, focus or tap)</Label>
              <p>
                <InfoTip term="pe" /> is 38, and the stock moves about twice as much as{" "}
                <InfoTip term="sp500">the overall market</InfoTip>. <InfoTip term="beta" iconOnly />
              </p>
              <Label>
                <span className="mt-6 block">Segmented control</span>
              </Label>
              <Segmented
                ariaLabel="How to invest"
                value={segDemo}
                onChange={setSegDemo}
                options={[
                  { value: "a", label: "All at once" },
                  { value: "b", label: "A little every month" },
                ]}
              />
              <div className="mt-5">
                <Expander label="Learn more" openLabel="Show less">
                  <p className="text-ink-2 text-small">
                    Extra detail lives here, so the first screen stays simple. It opens with a
                    gentle slide.
                  </p>
                </Expander>
              </div>
            </Card>
            <Card>
              <Label>Count-up numbers</Label>
              <p className="headline-1">
                <CountUp value={2940} prefix="$" />
              </p>
              <p className="text-ink-2 text-small mt-1">What $1,000 became in two years</p>
              <Label>
                <span className="mt-6 block">Loading skeleton</span>
              </Label>
              <div className="flex items-center gap-4">
                <Skeleton width={56} height={56} radius="full" />
                <div className="flex-1">
                  <Skeleton width="45%" height={18} />
                  <SkeletonText lines={2} className="mt-3" />
                </div>
              </div>
            </Card>
          </Two>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Verdict card" note="Score ring and the price next to its good price zone.">
          <Card>
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-10">
              <div className="flex items-center gap-5">
                <ScoreRing score={58} tone="caution" size="lg" label="out of 100" />
                <div className="flex flex-col gap-3 sm:hidden">
                  <ScoreRing score={82} tone="positive" size="md" />
                </div>
                <div className="hidden items-center gap-4 sm:flex">
                  <ScoreRing score={82} tone="positive" size="md" />
                  <ScoreRing score={67} tone="fair" size="sm" />
                  <ScoreRing score={31} tone="negative" size="sm" />
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <ChartFrame
                  headline={`Today's price is above ${name}'s good price zone.`}
                  explain="good_price_zone"
                >
                  <RangeBar
                    min={sample.week52.low}
                    max={sample.week52.high}
                    minLabel="52-week low"
                    maxLabel="52-week high"
                    zones={[{ ...sample.week52.zone, label: "Good price zone", tone: "positive" }]}
                    markers={[{ value: last.v, label: "Today", tone: "caution" }]}
                    ariaLabel="Price compared with the past year and the good price zone"
                  />
                </ChartFrame>
              </div>
            </div>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Vital sign visuals" note="One tiny picture per card.">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-5">
            {[
              {
                title: "Track record",
                pill: (
                  <StatusPill tone="positive" size="sm">
                    Strong
                  </StatusPill>
                ),
                visual: (
                  <Sparkline
                    data={sample.price1y}
                    width="fluid"
                    height={40}
                    area
                    ariaLabel="Up over the past year"
                  />
                ),
              },
              {
                title: "Price tag",
                pill: (
                  <StatusPill tone="caution" size="sm">
                    Pricey
                  </StatusPill>
                ),
                visual: <Gauge value={0.66} size={84} compact ariaLabel="Price tag" />,
              },
              {
                title: "Momentum",
                pill: (
                  <StatusPill tone="fair" size="sm">
                    Good
                  </StatusPill>
                ),
                visual: <TrendArrow direction="up" />,
              },
              {
                title: "Business health",
                pill: (
                  <StatusPill tone="positive" size="sm">
                    Strong
                  </StatusPill>
                ),
                visual: (
                  <HealthDots
                    compact
                    items={[
                      { label: "Growth", tone: "positive" },
                      { label: "Profit", tone: "positive" },
                      { label: "Debt", tone: "caution" },
                      { label: "Cash flow", tone: "positive" },
                    ]}
                  />
                ),
              },
              {
                title: "Bumpiness",
                pill: (
                  <StatusPill tone="caution" size="sm">
                    Bumpy
                  </StatusPill>
                ),
                visual: <Wave amplitude={0.7} tone="caution" drift />,
              },
            ].map((v) => (
              <Card
                key={v.title}
                padding="md"
                className="flex flex-col last:col-span-2 md:last:col-span-1"
              >
                <div className="flex h-12 items-center">{v.visual}</div>
                <p className="mt-3 text-[15px] font-semibold">{v.title}</p>
                <div className="mt-2">{v.pill}</div>
              </Card>
            ))}
          </div>
          <Card>
            <Label>Variants</Label>
            <div className="flex flex-wrap items-end gap-x-8 gap-y-5">
              <TrendArrow direction="up" />
              <TrendArrow direction="flat" />
              <TrendArrow direction="down" />
              <Wave amplitude={0.1} tone="positive" />
              <Wave amplitude={0.45} tone="neutral" />
              <Wave amplitude={1} tone="negative" />
              <HealthDots
                items={[
                  { label: "Growth", tone: "positive" },
                  { label: "Profit", tone: "caution" },
                  { label: "Debt", tone: "negative" },
                  { label: "Cash flow", tone: "positive" },
                ]}
              />
            </div>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Track record">
          <Card>
            <ChartFrame
              headline={`${name} is ${mainChange >= 0 ? "up" : "down"} ${formatPct(Math.abs(mainChange), { digits: 0 })} ${rangeWords[range]}.`}
              actions={<TimeRangePills value={range} onChange={setRange} />}
              explain="total_return"
              explainText="Drag across the chart to see the price on any day. The dotted line marks where the period started."
            >
              <PriceLine
                data={main}
                markers={mainMarkers}
                label={name}
                restLabel="Today"
                ariaLabel={`${name} price`}
              />
            </ChartFrame>
          </Card>
          <Card>
            <ChartFrame
              headline={`$1,000 in ${name} a year ago ${gap >= 0 ? "beat" : "trailed"} the S&P 500 by ${formatPct(Math.abs(gap), { digits: 0 })}.`}
              explain="sp500"
            >
              <PriceLine
                data={you}
                comparison={{ data: mkt, label: "S&P 500" }}
                label={name}
                formatValue={(v) => formatMoney(v, { cents: false })}
                restLabel="Today"
                ariaLabel={`$1,000 in ${name} compared with the S&P 500`}
              />
            </ChartFrame>
          </Card>
          <Two>
            <Card>
              <ChartFrame
                headline={`Up in ${upMonths} of the last 12 months.`}
                explain="total_return"
              >
                <MonthHeatmap data={sample.monthly12} />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame headline="Five years of months, good and bad." explain="total_return">
                <MonthHeatmap data={sample.monthly5y.slice(-59)} layout="calendar" />
              </ChartFrame>
            </Card>
          </Two>
          <Card>
            <ChartFrame
              headline={`The worst drop was ${formatPct(Math.abs(sample.worstDrawdown.v), { digits: 0 })}, in ${formatMonthYear(sample.worstDrawdown.t)}.`}
              explain="max_drawdown"
            >
              <PriceLine
                data={sample.drawdown5y}
                tone="negative"
                area
                areaBase={0}
                baseline={0}
                formatValue={(v) => formatPct(v, { digits: 0 })}
                markers={[{ t: sample.worstDrawdown.t, label: "Worst drop", kind: "low" }]}
                restLabel="Below its high today"
                showChange={false}
                height={200}
                ariaLabel={`How far ${name} fell from its highs`}
              />
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Price tag">
          <Two>
            <Card>
              <ChartFrame
                headline={`${name} costs ${formatPct(last.v / sample.fairValue.mid - 1, { digits: 0 })} more than our fair value estimate.`}
                explain="fair_value"
              >
                <RangeBar
                  min={90}
                  max={190}
                  showEndValues={false}
                  zones={[
                    {
                      from: sample.fairValue.low,
                      to: sample.fairValue.high,
                      label: "Fair value range",
                      tone: "accent",
                    },
                  ]}
                  markers={[
                    { value: sample.fairValue.mid, label: "Fair value", tone: "accent" },
                    { value: last.v, label: "Today", tone: "caution" },
                  ]}
                  ariaLabel="Today's price compared with fair value"
                />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame
                headline="The price tag sits between fair and pricey."
                explain="price_tag"
              >
                <div className="flex justify-center">
                  <Gauge value={0.62} size={220} ariaLabel="Price tag" />
                </div>
              </ChartFrame>
            </Card>
          </Two>
          <Card>
            <ChartFrame
              headline={`${name} is pricier than usual compared with its profits.`}
              explain="pe"
            >
              <PriceLine
                data={sample.peHistory}
                tone="caution"
                baseline={false}
                band={{ ...sample.peBand, label: "Usual range", tone: "neutral" }}
                formatValue={formatMultiple}
                restLabel="Price vs. profits today"
                showChange={false}
                height={210}
                ariaLabel="Price compared with profits over 5 years"
              />
            </ChartFrame>
          </Card>
          <Card>
            <ChartFrame
              headline={peerHeadline[peerMetric]}
              actions={
                <Segmented
                  ariaLabel="Compare on"
                  size="sm"
                  value={peerMetric}
                  onChange={setPeerMetric}
                  options={(Object.keys(sample.peers) as sample.PeerMetric[]).map((k) => ({
                    value: k,
                    label: k,
                  }))}
                />
              }
              explain={
                peerMetric === "Price vs. profits"
                  ? "pe"
                  : peerMetric === "Growth"
                    ? "revenue"
                    : "operating_margin"
              }
            >
              <CompareBars
                data={[...sample.peers[peerMetric]]}
                format={peerFmt[peerMetric]}
                ariaLabel={peerMetric}
              />
            </ChartFrame>
          </Card>
          <Card>
            <ChartFrame
              headline="Fair value changes a lot with small changes in what we assume."
              explain="dcf"
            >
              <TableHeatmap
                {...sample.dcfTable}
                rowTitle="Return investors expect"
                colTitle="Yearly growth"
                reference={last.v}
                ariaLabel="Fair value for different growth and return assumptions"
                caption={`Green cells are above today's price of ${formatMoney(last.v)}, red cells are below. The outlined cell is our main estimate.`}
              />
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Momentum">
          <Card>
            <ChartFrame headline={trendHeadline} explain="moving_average">
              <PriceLine
                data={sample.price1y}
                baseline={false}
                overlays={[
                  { data: sample.ma50, label: "50-day average", tone: "accent" },
                  { data: sample.ma200, label: "200-day average", dashed: true },
                ]}
                band={{ ...sample.week52.zone, label: "Good price zone", tone: "positive" }}
                markers={sample.crossovers
                  .slice(-2)
                  .map((c) => ({
                    t: c.t,
                    label: c.up ? "Trend turned up here" : "Trend turned down here",
                    kind: "cross" as const,
                  }))}
                restLabel="Today"
                showChange={false}
                height={260}
                ariaLabel={`${name} price with its 50-day and 200-day averages`}
              />
            </ChartFrame>
          </Card>
          <Two>
            <Card>
              <ChartFrame headline="Buying pressure is in the normal range." explain="rsi">
                <RsiMeter value={46} />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame headline="The stock has been running hot lately." explain="rsi">
                <RsiMeter value={78} />
              </ChartFrame>
            </Card>
          </Two>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Business health">
          <Two>
            <Card>
              <ChartFrame
                headline="Sales grew 62% last year and profit grew with them."
                explain="revenue"
              >
                <BarSeries
                  data={sample.revenueBars}
                  valueLabel="Sales"
                  overlayLabel="Profit"
                  ariaLabel="Yearly sales and profit"
                />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame
                headline="Real cash the business generates keeps climbing."
                explain="free_cash_flow"
              >
                <BarSeries
                  data={sample.fcfBars}
                  tone="positive"
                  ariaLabel="Free cash flow by year"
                />
              </ChartFrame>
            </Card>
          </Two>
          <Two>
            <Card>
              <ChartFrame
                headline="Keeps about 66 cents of every sales dollar as profit."
                explain="operating_margin"
              >
                <PriceLine
                  data={sample.operatingMargin}
                  tone="positive"
                  baseline={false}
                  overlays={[{ data: sample.grossMargin, label: "After making the product" }]}
                  label="After running the business"
                  formatValue={(v) => formatPct(v, { digits: 0 })}
                  formatDate={formatMonthYear}
                  restLabel="Latest quarter"
                  showChange={false}
                  yDomain={[0, 0.9]}
                  height={220}
                  ariaLabel="Profit margins over time"
                />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame headline="Has more cash than debt." explain="net_cash">
                <StackedPair
                  left={{
                    label: "Cash and investments",
                    parts: sample.cashVsDebt.cash,
                    tone: "positive",
                  }}
                  right={{ label: "Debt", parts: sample.cashVsDebt.debt, tone: "neutral" }}
                />
              </ChartFrame>
            </Card>
          </Two>
          <Card>
            <ChartFrame
              headline="Profit beat what experts expected in 4 of the last 6 quarters."
              explain="earnings"
            >
              <BarSeries
                data={sample.quarterlyEpsSurprise}
                tone="sign"
                format={(v) => `${v > 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`}
                height={190}
                ariaLabel="Profit per share compared with expectations"
              />
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Bumpiness">
          <Two>
            <Card>
              <ChartFrame
                headline={`${name} moves about three times as much as the market in a day.`}
                explain="volatility"
              >
                <Histogram bins={sample.dailyMoveBins} stockLabel={name} tone="caution" />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame
                headline="A rough month could knock about $138 off a $1,000 investment."
                explain="var"
              >
                <ShrinkBar from={sample.valueAtRisk.from} to={sample.valueAtRisk.to} />
              </ChartFrame>
            </Card>
          </Two>
          <Card>
            <ChartFrame headline="Right now the ride is about as bumpy as usual." explain="garch">
              <PriceLine
                data={sample.garchVol}
                tone="caution"
                baseline={false}
                referenceLine={{
                  value: sample.garchLongRun,
                  label: "Usual level",
                  tone: "neutral",
                }}
                formatValue={(v) => formatPct(v, { digits: 0 })}
                restLabel="Yearly swing today"
                showChange={false}
                height={200}
                ariaLabel="How bumpy the stock is now compared with usual"
              />
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Where could it go?">
          <Card>
            <ChartFrame
              headline={`In most of our 10,000 simulations, ${name} ends up between ${formatMoney(fcEnd.p10, { cents: false })} and ${formatMoney(fcEnd.p90, { cents: false })} by ${formatMonthLong(fcEnd.t)}.`}
              actions={
                <Segmented
                  ariaLabel="How far ahead"
                  size="sm"
                  value={horizon}
                  onChange={setHorizon}
                  options={(Object.keys(sample.horizons) as sample.SampleHorizon[]).map((k) => ({
                    value: k,
                    label: k,
                  }))}
                />
              }
              footnote="This is a range of possibilities, not a prediction."
              explain="monte_carlo"
            >
              <ForecastCone history={historyForCone} forecast={fc} samplePaths={paths} />
            </ChartFrame>
          </Card>
          <Two>
            <Card>
              <ChartFrame
                headline={`There is about a ${formatPct(pUp, { digits: 0 })} chance it is higher than today.`}
                explain="percentile"
              >
                <SplitBar
                  left={{ label: "Higher than today", value: pUp, tone: "positive" }}
                  right={{ label: "Lower than today", value: 1 - pUp, tone: "neutral" }}
                />
              </ChartFrame>
            </Card>
            <Card>
              <ChartFrame
                headline="The pros expect a higher price, on average."
                explain="analyst_target"
              >
                <RangeBar
                  min={sample.analystTargets.low}
                  max={sample.analystTargets.high}
                  minLabel="Lowest target"
                  maxLabel="Highest target"
                  markers={[
                    { value: sample.analystTargets.mean, label: "Average", tone: "accent" },
                    { value: last.v, label: "Today", tone: "neutral" },
                  ]}
                  ariaLabel="Analyst price targets"
                />
              </ChartFrame>
            </Card>
          </Two>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="What if I had invested?">
          <Card>
            <ChartFrame
              headline={`If you had put $1,000 into ${name} 2 years ago, it would be worth ${formatMoney(mode === "lump" ? wiEnd.lump : wiEnd.dca, { cents: false })} today.`}
              caption={`The S&P 500 would have made it ${formatMoney(wiEnd.market, { cents: false })}.`}
              actions={
                <Segmented
                  ariaLabel="How to invest"
                  size="sm"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "lump", label: "All at once" },
                    { value: "dca", label: "A little every month" },
                  ]}
                />
              }
              explain="dca"
            >
              <PriceLine
                data={mode === "lump" ? wi.lump : wi.dca}
                tone="accent"
                area
                baseline={1000}
                overlays={[
                  {
                    data: mode === "lump" ? wi.dca : wi.lump,
                    label: mode === "lump" ? "A little every month" : "All at once",
                    tone: "accent",
                    dashed: true,
                  },
                ]}
                comparison={{ data: wi.market, label: "S&P 500" }}
                label={mode === "lump" ? "All at once" : "A little every month"}
                formatValue={(v) => formatMoney(v, { cents: false })}
                restLabel="Today"
                showChange={false}
                height={260}
                ariaLabel="Growth of your money"
              />
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="In the news">
          <Card>
            <ChartFrame
              headline="Mostly good news this month, and the price held up."
              explain="sentiment"
            >
              <SentimentStrip prices={sample.price30d} items={sample.newsItems} />
              <div className="mt-3 flex flex-wrap gap-2">
                <StatusPill tone="positive" size="sm" icon="arrowUp">
                  Positive
                </StatusPill>
                <StatusPill tone="neutral" size="sm">
                  Neutral
                </StatusPill>
                <StatusPill tone="negative" size="sm" icon="arrowDown">
                  Negative
                </StatusPill>
              </div>
            </ChartFrame>
          </Card>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Compare">
          <Card>
            <ChartFrame
              headline={`$1,000 in each, one year ago. ${compareLeader} came out ahead.`}
              explain="total_return"
            >
              <PriceLine
                data={sample.compareSeries.NVDA}
                tone="accent"
                baseline={1000}
                overlays={[
                  { data: sample.compareSeries.AMD, label: "AMD", tone: "ink" },
                  { data: sample.compareSeries.MSFT, label: "MSFT" },
                ]}
                label="NVDA"
                formatValue={(v) => formatMoney(v, { cents: false })}
                restLabel="NVDA today"
                showChange={false}
                height={250}
                ariaLabel="Three stocks compared, each starting at $1,000"
              />
            </ChartFrame>
          </Card>
          <Two>
            <Card>
              <Label>Vital signs side by side</Label>
              <table className="w-full table-fixed border-separate border-spacing-y-2 text-left text-[14px]">
                <thead>
                  <tr className="text-ink-3 text-[12px]">
                    <th className="w-[32%] font-medium" scope="col">
                      <span className="sr-only">Vital sign</span>
                    </th>
                    {["NVDA", "AMD", "MSFT"].map((t) => (
                      <th key={t} scope="col" className="font-semibold">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Track record", ["positive", "Strong"], ["fair", "Good"], ["fair", "Good"]],
                      ["Price tag", ["caution", "Pricey"], ["fair", "Fair"], ["caution", "Pricey"]],
                      ["Momentum", ["caution", "Mixed"], ["positive", "Strong"], ["fair", "Good"]],
                      [
                        "Business health",
                        ["positive", "Strong"],
                        ["caution", "Mixed"],
                        ["positive", "Strong"],
                      ],
                      [
                        "Bumpiness",
                        ["caution", "Bumpy"],
                        ["negative", "Very bumpy"],
                        ["positive", "Calm"],
                      ],
                    ] as Array<[string, [Tone, string], [Tone, string], [Tone, string]]>
                  ).map(([row, ...cells]) => (
                    <tr key={row}>
                      <th scope="row" className="text-ink-2 pr-2 font-medium">
                        {row}
                      </th>
                      {cells.map(([tone, word], i) => (
                        <td key={i}>
                          <StatusPill tone={tone} size="sm" icon={false} wrap>
                            {word}
                          </StatusPill>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card>
              <ChartFrame
                headline="Top-left is the sweet spot: higher return, less bumpy."
                explain="volatility"
              >
                <Scatter
                  points={sample.riskReturn}
                  xCaption="Bumpier"
                  yCaption="Higher return"
                  sweetSpot={{ corner: "top-left", label: "Sweet spot" }}
                />
              </ChartFrame>
            </Card>
          </Two>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section title="Watchlist rows">
          <Card padding="none">
            <ul>
              {sample.watchlist.map((w, i) => (
                <li
                  key={w.ticker}
                  className={`flex items-center gap-3 px-5 py-4 sm:px-6 ${i ? "border-line border-t" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{w.ticker}</p>
                    <p className="text-ink-3 text-caption truncate">{w.name}</p>
                  </div>
                  <Sparkline data={w.series} width={72} height={30} />
                  <div className="tabular w-[84px] text-right">
                    <p className="font-semibold">{formatMoney(w.price)}</p>
                    <p
                      className="text-caption font-medium"
                      style={{ color: w.change >= 0 ? "var(--green-text)" : "var(--red-text)" }}
                    >
                      {w.change >= 0 ? "▲" : "▼"} {formatPct(Math.abs(w.change), { digits: 1 })}
                    </p>
                  </div>
                  <span className="hidden w-[196px] justify-end sm:flex">
                    <StatusPill
                      tone={i === 0 ? "caution" : i === 1 ? "fair" : "positive"}
                      size="sm"
                    >
                      {i === 0 ? "Wait for a better price" : i === 1 ? "Fair" : "Looks attractive"}
                    </StatusPill>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <p className="text-ink-3 text-caption">
            Sample data as of {formatDate(sample.sampleToday)}. Company size shown elsewhere as{" "}
            {formatCompactMoney(3.75e12)}.
          </p>
        </Section>
      </div>
    </div>
  );
}
