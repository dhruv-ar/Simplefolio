"use client";

import { RangeBar, ScoreRing } from "@/components/charts";
import { Card, Icon, InfoTip, StatusPill } from "@/components/ui";
import type { Summary } from "@/lib/types";

const directionIcon = { positive: "check", negative: "alert", neutral: "minus" } as const;
const directionColor = {
  positive: "text-green-text",
  negative: "text-amber-text",
  neutral: "text-ink-3",
} as const;

/** The answer. Everything a first-time reader needs sits in this one card. */
export function VerdictCard({ s }: { s: Summary }) {
  const v = s.verdict;
  const names = Object.fromEntries(s.vitals.map((x) => [x.id, x.name]));
  return (
    <Card as="section" aria-labelledby="verdict-title" className="mt-6">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
        <div className="min-w-0 flex-1">
          <p className="eyebrow mb-3" id="verdict-title">
            Our verdict
          </p>
          <StatusPill tone={v.tone} size="lg" wrap>
            {v.label}
          </StatusPill>
          <p className="headline-3 mt-4 max-w-[30ch] text-balance">{v.headline}</p>
        </div>
        {v.score !== null ? (
          <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:gap-2">
            <ScoreRing score={v.score} tone={v.tone} size="lg" name="Plainly Score" />
            <span className="text-ink-2 text-[14px]">
              <InfoTip term="plainly_score">Plainly Score</InfoTip>
            </span>
          </div>
        ) : null}
      </div>

      {v.reasons.length > 0 ? (
        <div className="mt-7">
          <h3 className="text-ink text-[15px] font-semibold">Why we say this</h3>
          <ul className="mt-2">
            {v.reasons.map((r) => (
              <li key={r.vital} className="border-line flex gap-3 border-b py-3 last:border-b-0">
                <Icon
                  name={directionIcon[r.direction]}
                  size={18}
                  strokeWidth={2.2}
                  className={`mt-[3px] shrink-0 ${directionColor[r.direction]}`}
                />
                <p className="text-ink min-w-0 text-[16px] leading-snug">
                  {r.text}{" "}
                  <a
                    href={`#vital-${r.vital}`}
                    className="text-blue-text text-[14px] font-medium whitespace-nowrap"
                  >
                    {names[r.vital]}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {s.zone ? (
        <div className="bg-surface-2 mt-6 rounded-2xl px-5 pt-5 pb-4">
          <p className="text-ink text-[16px] font-semibold text-balance">{s.zone.text}</p>
          <div className="mt-4">
            <RangeBar
              min={Math.min(s.zone.low_52w, s.zone.low)}
              max={Math.max(s.zone.high_52w, s.price)}
              minLabel="52-week low"
              maxLabel="52-week high"
              zones={[
                { from: s.zone.low, to: s.zone.high, label: "Good price zone", tone: "positive" },
              ]}
              markers={[
                { value: s.price, label: "Today", tone: s.zone.in_zone ? "positive" : v.tone },
              ]}
              ariaLabel="Today's price compared with the past year and the good price zone"
              description={s.zone.text}
            />
          </div>
          <p className="text-ink-3 mt-3 text-[13px]">
            <InfoTip term="good_price_zone">How we find the good price zone</InfoTip>
          </p>
        </div>
      ) : null}
    </Card>
  );
}
