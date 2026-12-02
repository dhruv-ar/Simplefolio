"use client";

import { useState } from "react";
import { ChartFrame, ForecastCone, RangeBar, SplitBar } from "@/components/charts";
import { Card, Segmented } from "@/components/ui";
import { formatMoney, formatPct } from "@/lib/format";
import type { Forecast, Summary } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ErrorNote, LoadingCard, Unavailable } from "./shared";

const HORIZONS = [
  { value: "1m", label: "1 month" },
  { value: "3m", label: "3 months" },
  { value: "1y", label: "1 year" },
] as const;
type Horizon = (typeof HORIZONS)[number]["value"];
const dollars = (v: number) => formatMoney(v, { cents: v < 20 });

export function ForecastSection({ s }: { s: Summary }) {
  const [horizon, setHorizon] = useState<Horizon>("3m");
  const {
    data: f,
    error,
    loading,
    retry,
  } = useApi<Forecast>(`stock/${s.ticker}/forecast?horizon=${horizon}`);

  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (!f) return <LoadingCard height={300} label="Running simulations" />;
  if (!f.available) return <Unavailable>{f.message}</Unavailable>;

  const [range, chance] = f.caption.split(". There is ");
  return (
    <div className="grid gap-4 sm:grid-cols-2" aria-busy={loading}>
      <Card className="sm:col-span-2">
        <ChartFrame
          headline={`${range}.`}
          actions={
            <Segmented
              ariaLabel="How far ahead"
              size="sm"
              value={horizon}
              onChange={setHorizon}
              options={[...HORIZONS]}
            />
          }
          footnote={f.note}
          explain="monte_carlo"
        >
          <ForecastCone
            history={f.history}
            forecast={f.cone.slice(1)}
            samplePaths={f.sample_paths.map((p) => p.slice(1))}
            tone="accent"
            formatValue={dollars}
            ariaLabel={`Range of simulated prices for ${s.name}`}
            description={f.caption}
          />
        </ChartFrame>
      </Card>
      <Card>
        <ChartFrame
          headline={chance ? `There is ${chance}` : "Chance it ends higher than today."}
          explain="percentile"
          expandable={false}
        >
          <SplitBar
            left={{ label: "Higher than today", value: f.prob_above, tone: "positive" }}
            right={{ label: "Lower than today", value: 1 - f.prob_above, tone: "neutral" }}
            format={(v) => formatPct(v, { digits: 0 })}
          />
        </ChartFrame>
        {f.tested ? (
          <p className="text-ink-3 mt-4 text-[13px] leading-snug">{f.tested.text}</p>
        ) : null}
      </Card>
      {f.analyst_targets ? (
        <Card>
          <ChartFrame
            headline={f.analyst_targets.headline}
            explain="analyst_target"
            expandable={false}
          >
            <RangeBar
              min={Math.min(f.analyst_targets.low, f.analyst_targets.price)}
              max={Math.max(f.analyst_targets.high, f.analyst_targets.price)}
              minLabel="Lowest guess"
              maxLabel="Highest guess"
              markers={[
                { value: f.analyst_targets.mean, label: "Average", tone: "accent" },
                { value: f.analyst_targets.price, label: "Today", tone: "neutral" },
              ]}
              ariaLabel="Analyst price targets compared with today's price"
              description={f.analyst_targets.headline}
            />
          </ChartFrame>
          <p className="text-ink-3 mt-4 text-[13px] leading-snug">
            These are other people&apos;s guesses, not ours. Analysts are often too hopeful.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
