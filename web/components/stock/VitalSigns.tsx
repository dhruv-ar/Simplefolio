"use client";

import Link from "next/link";
import { useState } from "react";
import { Gauge, HealthDots, Sparkline, TrendArrow, Wave } from "@/components/charts";
import { Card, Icon, StatusPill } from "@/components/ui";
import type { Tone } from "@/lib/tone";
import type { Sections, Summary, Vital } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ErrorNote, TextSkeleton } from "./shared";
import { VitalCharts } from "./VitalCharts";

const dotTone: Record<string, Tone> = { green: "positive", amber: "caution", red: "negative" };
const dotWord: Record<string, string> = { green: "Good", amber: "Okay", red: "Weak" };

function MiniVisual({ v }: { v: Vital }) {
  const m = v.mini;
  if (!m) return <div className="h-11" />;
  switch (m.type) {
    case "sparkline":
      return (
        <Sparkline data={m.points} width="fluid" height={44} ariaLabel="Price over the past year" />
      );
    case "gauge":
      return <Gauge value={m.value} compact size={92} ariaLabel={`Price tag: ${m.label}`} />;
    case "trend":
      return <TrendArrow direction={m.direction} tone={v.tone} size={44} />;
    case "dots":
      return (
        <HealthDots
          compact
          items={m.dots.map((d) => ({
            label: d.label,
            tone: d.color ? dotTone[d.color] : "neutral",
            status: d.color ? dotWord[d.color] : "No data",
          }))}
        />
      );
    case "wave":
      return <Wave amplitude={m.amplitude} tone={v.tone} height={44} />;
  }
}

function VitalCard({ v, open, onToggle }: { v: Vital; open: boolean; onToggle: () => void }) {
  return (
    <Card
      as="article"
      id={`vital-${v.id}`}
      padding="md"
      aria-labelledby={`vital-${v.id}-name`}
      className={`flex scroll-mt-20 flex-col ${open ? "ring-blue ring-2" : ""}`}
    >
      <div className="flex h-12 items-center">
        <MiniVisual v={v} />
      </div>
      <h3 id={`vital-${v.id}-name`} className="text-ink mt-3 text-[17px] font-semibold">
        {v.name}
      </h3>
      <p className="text-ink-3 text-[13px]">{v.question}</p>
      <div className="mt-3">
        {v.available && v.status ? (
          <StatusPill tone={v.tone} size="sm">
            {v.status}
          </StatusPill>
        ) : (
          <StatusPill tone="neutral" size="sm" icon="minus">
            Not available
          </StatusPill>
        )}
      </div>
      <p className="text-ink-2 mt-3 flex-1 text-[14px] leading-snug">{v.sentence}</p>
      {v.available ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`vital-panel-${v.id}`}
          className="text-blue-text mt-3 inline-flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold"
        >
          {open ? "Show less" : "Learn more"}
          <Icon
            name="chevronDown"
            size={15}
            className={`transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      ) : null}
    </Card>
  );
}

function Panel({ v, s }: { v: Vital; s: Summary }) {
  const { data, error, loading, retry } = useApi<Sections>(`stock/${s.ticker}/sections`);
  return (
    <div
      id={`vital-panel-${v.id}`}
      role="region"
      aria-label={`${v.name} in detail`}
      className="col-span-full lg:order-last"
    >
      <div className="bg-bg-subtle rounded-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="headline-3">{v.question}</h3>
          <Link href={`/learn#${v.id}`} className="text-blue-text text-[14px] font-semibold">
            What is {v.name.toLowerCase()}?
          </Link>
        </div>
        {error ? (
          <ErrorNote message={error} onRetry={retry} />
        ) : loading || !data ? (
          <TextSkeleton lines={4} />
        ) : (
          <VitalCharts vital={v.id} charts={data[v.id]} ticker={s.ticker} name={s.name} />
        )}
      </div>
    </div>
  );
}

/** Five cards, one per vital sign. "Learn more" opens that sign's charts. */
export function VitalSigns({ s }: { s: Summary }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <div className="grid grid-flow-dense grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {s.vitals.map((v) => (
        <FragmentWithPanel
          key={v.id}
          v={v}
          s={s}
          open={openId === v.id}
          onToggle={() => setOpenId(openId === v.id ? null : v.id)}
        />
      ))}
    </div>
  );
}

function FragmentWithPanel({
  v,
  s,
  open,
  onToggle,
}: {
  v: Vital;
  s: Summary;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <VitalCard v={v} open={open} onToggle={onToggle} />
      {open ? <Panel v={v} s={s} /> : null}
    </>
  );
}
