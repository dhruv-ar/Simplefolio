"use client";

import { ChartFrame, SentimentStrip } from "@/components/charts";
import { Card, StatusPill } from "@/components/ui";
import type { Tone } from "@/lib/tone";
import type { News, SentimentLabel, Summary } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ErrorNote, LoadingCard, Unavailable } from "./shared";

const tone: Record<SentimentLabel, Tone> = {
  Positive: "positive",
  Neutral: "neutral",
  Negative: "negative",
};

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function NewsSection({ s }: { s: Summary }) {
  const { data, error, retry } = useApi<News>(`stock/${s.ticker}/news`);
  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (!data) return <LoadingCard height={160} label="Loading recent news" />;
  if (data.items.length === 0)
    return <Unavailable>No recent news about {s.name} right now.</Unavailable>;
  const wordList = data.items.some((i) => i.sentiment_source === "word list");
  return (
    <Card>
      {data.strip.dots.length > 0 ? (
        <ChartFrame headline={data.strip.headline} explain="sentiment" expandable={false}>
          <SentimentStrip
            prices={data.strip.prices}
            items={data.strip.dots}
            ariaLabel={`News about ${s.name} over the past 30 days, under its price`}
          />
        </ChartFrame>
      ) : null}
      <ul className="mt-4">
        {data.items.map((n) => (
          <li key={n.url} className="border-line border-t py-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusPill tone={tone[n.sentiment]} size="sm">
                {n.sentiment}
              </StatusPill>
              <span className="text-ink-3 text-[13px]">
                {n.source} · {ago(n.published_at)}
              </span>
            </div>
            <a
              href={n.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink text-[16px] leading-snug font-semibold hover:underline"
            >
              {n.title}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {n.summary ? (
              <p className="text-ink-2 mt-1 line-clamp-2 text-[14px] leading-snug">{n.summary}</p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-ink-3 border-line border-t pt-3 text-[13px] leading-snug">
        Headlines and summaries are written by the news source, not by us.
        {wordList
          ? " The good, neutral or bad tag comes from a simple count of positive and negative words."
          : ""}
      </p>
    </Card>
  );
}
