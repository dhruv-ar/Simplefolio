"use client";

import type { ReactNode } from "react";
import { Card, InfoTip, Skeleton, SkeletonText } from "@/components/ui";
import { formatCompactMoney, formatMoney, formatMultiple, formatPct } from "@/lib/format";
import type { Stat, StatFormat } from "@/lib/types";

/** A page section: small label, one question as the heading, then content. */
export function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 py-8 sm:py-10">
      {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
      <h2 id={`${id}-title`} className="headline-2 mb-5">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ChartSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div aria-hidden="true">
      <Skeleton width="72%" height={24} />
      <div className="mt-4">
        <Skeleton width="100%" height={height} radius={16} />
      </div>
    </div>
  );
}

export function LoadingCard({ height = 220, label }: { height?: number; label: string }) {
  return (
    <Card role="status" aria-label={label}>
      <ChartSkeleton height={height} />
      <span className="sr-only">{label}</span>
    </Card>
  );
}

export function TextSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" aria-label="Loading">
      <SkeletonText lines={lines} />
    </div>
  );
}

/** A friendly failure message with a way to try again. Never blames the reader. */
export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="bg-surface-2 text-ink-2 rounded-2xl px-5 py-4 text-[15px]">
      <p>{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="text-blue-text mt-2 inline-flex min-h-11 items-center font-semibold"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Unavailable({ children }: { children: ReactNode }) {
  return <p className="bg-surface-2 text-ink-2 rounded-2xl px-5 py-4 text-[15px]">{children}</p>;
}

export function formatStat(value: number, format: StatFormat): string {
  switch (format) {
    case "money":
      return formatMoney(value);
    case "big_money":
      return formatCompactMoney(value);
    case "multiple":
      return formatMultiple(value);
    case "percent":
      return formatPct(value, { digits: Math.abs(value) < 0.1 ? 1 : 0 });
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
}

/** Label and value pairs. Jargon terms carry an info tip from the glossary. */
export function StatList({ stats, columns = 2 }: { stats: Stat[]; columns?: 1 | 2 }) {
  return (
    <dl className={`grid gap-x-10 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
      {stats.map((s) => (
        <div
          key={s.label}
          className="border-line flex items-baseline justify-between gap-4 border-b py-3 text-[15px]"
        >
          <dt className="text-ink-2 min-w-0">
            {s.glossary ? <InfoTip term={s.glossary}>{s.label}</InfoTip> : s.label}
          </dt>
          <dd className="tabular text-ink shrink-0 font-semibold">
            {formatStat(s.value, s.format)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
