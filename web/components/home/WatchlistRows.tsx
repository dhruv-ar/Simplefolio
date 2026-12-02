"use client";

import Link from "next/link";
import { Sparkline } from "@/components/charts";
import { Skeleton, StatusPill } from "@/components/ui";
import { formatMoney, formatPct } from "@/lib/format";
import { toneForChange } from "@/lib/tone";
import type { WatchRow } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useWatchlist } from "@/lib/watchlist";

/** Saved stocks, one line each: ticker, sparkline, price, today's change and verdict. */
export function WatchlistRows({ emptyText }: { emptyText?: string }) {
  const { tickers } = useWatchlist();
  const { data, error } = useApi<{ rows: WatchRow[] }>(
    tickers.length ? `watchlist?tickers=${tickers.map(encodeURIComponent).join(",")}` : null,
  );
  if (tickers.length === 0) {
    return emptyText ? <p className="text-ink-2 text-[16px]">{emptyText}</p> : null;
  }
  if (error) return <p className="text-ink-2 text-[15px]">{error}</p>;
  if (!data) {
    return (
      <div role="status" aria-label="Loading your watchlist" className="space-y-2">
        {tickers.slice(0, 5).map((t) => (
          <Skeleton key={t} width="100%" height={64} radius={18} />
        ))}
      </div>
    );
  }
  return (
    <ul className="border-line bg-surface rounded-card divide-line divide-y overflow-hidden border text-left">
      {data.rows.map((r) => {
        const tone = r.change_pct === null ? "neutral" : toneForChange(r.change_pct, 0.0005);
        return (
          <li key={r.ticker}>
            <Link
              href={`/s/${r.ticker}`}
              className="hover:bg-surface-2 grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors sm:grid-cols-[minmax(0,1.2fr)_88px_auto_minmax(0,1fr)] sm:px-5"
            >
              <span className="min-w-0">
                <span className="text-ink block text-[16px] font-semibold">{r.ticker}</span>
                <span className="text-ink-3 block truncate text-[13px]">{r.name}</span>
              </span>
              <span className="hidden sm:block" aria-hidden="true">
                <Sparkline data={r.sparkline} width={88} height={32} />
              </span>
              <span className="tabular text-right">
                <span className="text-ink block text-[16px] font-semibold">
                  {formatMoney(r.price)}
                </span>
                {r.change_pct !== null ? (
                  <span
                    className={`block text-[13px] font-semibold ${tone === "positive" ? "text-green-text" : tone === "negative" ? "text-red-text" : "text-ink-2"}`}
                  >
                    {r.change_pct >= 0 ? "+" : "−"}
                    {formatPct(Math.abs(r.change_pct), { digits: 2 })} today
                  </span>
                ) : null}
              </span>
              <span className="col-span-2 sm:col-span-1 sm:justify-self-end">
                <StatusPill tone={r.verdict.tone} size="sm">
                  {r.verdict.label}
                </StatusPill>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
