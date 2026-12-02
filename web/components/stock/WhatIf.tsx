"use client";

import { useId, useMemo, useState } from "react";
import { ChartFrame, PriceLine } from "@/components/charts";
import { Card, CountUp, Segmented } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { Point, Simulation, Summary } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ErrorNote, LoadingCard, Unavailable } from "./shared";

const dollars = (v: number) => formatMoney(v, { cents: false });
type Mode = "lump" | "monthly";

/**
 * "What if I had invested?" The API returns the value of $1 over time, so the
 * amount slider updates instantly without another request. The sentence uses
 * the same template as the API (api/app/language/templates.py, what_if_sentence).
 */
export function WhatIfSection({ s }: { s: Summary }) {
  const [amount, setAmount] = useState(1000);
  const [mode, setMode] = useState<Mode>("lump");
  const [years, setYears] = useState("2");
  const sliderId = useId();
  const {
    data: sim,
    error,
    loading,
    retry,
  } = useApi<Simulation>(`stock/${s.ticker}/simulate?years=${years}`);

  const series = useMemo(() => {
    if (!sim?.available) return null;
    const scale = (key: keyof Simulation["per_dollar"]): Point[] =>
      sim.dates.map((t, i) => ({ t, v: Math.round(sim.per_dollar[key][i] * amount) }));
    return { you: scale(mode), market: scale(`market_${mode}`) };
  }, [sim, amount, mode]);

  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (!sim) return <LoadingCard height={280} label="Loading the what-if simulator" />;

  const span = years === "1" ? "a year" : `${years} years`;
  const value = sim.available ? sim.multiples[mode] * amount : 0;
  const market = sim.available ? sim.multiples[`market_${mode}`] * amount : 0;
  const lead =
    mode === "monthly"
      ? `If you had put ${dollars(amount)} into ${s.name} a little every month over the past ${span}`
      : `If you had put ${dollars(amount)} into ${s.name} ${span} ago`;

  const controls = (
    <div className="mb-6 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
      <div>
        <label
          htmlFor={sliderId}
          className="text-ink-2 flex items-baseline justify-between text-[14px]"
        >
          <span>Amount invested</span>
          <span className="tabular text-ink text-[19px] font-semibold">{dollars(amount)}</span>
        </label>
        <input
          id={sliderId}
          type="range"
          min={100}
          max={10000}
          step={100}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          aria-valuetext={dollars(amount)}
          className="accent-blue mt-2 h-11 w-full cursor-pointer"
        />
        <div className="text-ink-3 tabular -mt-1 flex justify-between text-[12px]">
          <span>$100</span>
          <span>$10,000</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Segmented
          ariaLabel="How the money went in"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "lump", label: "All at once" },
            { value: "monthly", label: "A little every month" },
          ]}
        />
        <Segmented
          ariaLabel="How long ago"
          size="sm"
          value={years}
          onChange={setYears}
          options={[
            { value: "1", label: "1 year" },
            { value: "2", label: "2 years" },
            { value: "5", label: "5 years" },
          ]}
        />
      </div>
    </div>
  );

  return (
    <Card aria-busy={loading}>
      {controls}
      {!sim.available || !series ? (
        <Unavailable>{sim.message}</Unavailable>
      ) : (
        <>
          <ChartFrame
            headline={`${lead}, it would be worth ${dollars(value)} today.`}
            caption={`The same money in the S&P 500 would be worth ${dollars(market)}.`}
            explain={mode === "monthly" ? "dca" : "total_return"}
          >
            <PriceLine
              data={series.you}
              comparison={{ data: series.market, label: "S&P 500" }}
              tone="accent"
              area
              baseline={amount}
              label={s.name}
              formatValue={dollars}
              restLabel="Worth today"
              showChange={false}
              ariaLabel={`Growth of ${dollars(amount)} in ${s.name} compared with the S&P 500`}
            />
          </ChartFrame>
          <dl className="mt-5 grid grid-cols-2 gap-4">
            <div className="bg-blue-tint rounded-2xl px-4 py-3">
              <dt className="text-ink-2 text-[13px]">{s.name}</dt>
              <dd className="tabular text-ink text-[24px] font-bold tracking-tight">
                <CountUp value={value} prefix="$" decimals={0} />
              </dd>
            </div>
            <div className="bg-surface-2 rounded-2xl px-4 py-3">
              <dt className="text-ink-2 text-[13px]">S&amp;P 500</dt>
              <dd className="tabular text-ink text-[24px] font-bold tracking-tight">
                <CountUp value={market} prefix="$" decimals={0} />
              </dd>
            </div>
          </dl>
          <p className="text-ink-3 mt-4 text-[13px]">
            Includes dividends. Past results say nothing certain about the future.
          </p>
        </>
      )}
    </Card>
  );
}
