"use client";

import { motion } from "motion/react";
import { CountUp } from "@/components/ui/CountUp";
import { toneText, type Tone } from "@/lib/tone";
import { clamp, motionKey, useChartMotion } from "./internal";
import { chartTheme } from "./theme";

export interface ScoreRingProps {
  /** 0 to 100. */
  score: number;
  /** Ring color, usually the verdict tone. */
  tone: Tone;
  /** sm 44px, md 96px, lg 148px. Default "md". */
  size?: "sm" | "md" | "lg";
  /** Small text under the number (md and lg only), e.g. "out of 100". */
  label?: string;
  /** Name used in the text alternative. Default "Plainly Score". */
  name?: string;
}

const dims = {
  sm: { px: 44, stroke: 5, font: 15, labelFont: 0 },
  md: { px: 96, stroke: 9, font: 30, labelFont: 10 },
  lg: { px: 148, stroke: 13, font: 46, labelFont: 12 },
} as const;

/** Apple Watch activity-style ring that fills to the score while the number counts up. */
export function ScoreRing({
  score,
  tone,
  size = "md",
  label,
  name = "Plainly Score",
}: ScoreRingProps) {
  const animate = useChartMotion();
  const d = dims[size];
  const s = clamp(score, 0, 100);
  const r = (d.px - d.stroke) / 2;
  const c = 2 * Math.PI * r;
  const target = c * (1 - s / 100);

  return (
    <div
      role="img"
      aria-label={`${name}: ${Math.round(s)} out of 100`}
      style={{ position: "relative", width: d.px, height: d.px, flexShrink: 0 }}
    >
      <svg
        width={d.px}
        height={d.px}
        viewBox={`0 0 ${d.px} ${d.px}`}
        aria-hidden="true"
        style={{ display: "block" }}
      >
        <circle
          cx={d.px / 2}
          cy={d.px / 2}
          r={r}
          fill="none"
          stroke={chartTheme.color.tone(tone)}
          strokeOpacity={0.18}
          strokeWidth={d.stroke}
        />
        <motion.circle
          key={motionKey(animate)}
          cx={d.px / 2}
          cy={d.px / 2}
          r={r}
          fill="none"
          stroke={chartTheme.color.tone(tone)}
          strokeWidth={d.stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: animate ? c : target }}
          animate={{ strokeDashoffset: target }}
          transition={{
            duration: animate ? chartTheme.motion.ring : 0,
            ease: chartTheme.motion.ease,
          }}
          transform={`rotate(-90 ${d.px / 2} ${d.px / 2})`}
        />
      </svg>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1,
          fontSize: d.font,
          color: "var(--text)",
        }}
      >
        <CountUp
          value={Math.round(s)}
          duration={chartTheme.motion.ring}
          className="font-bold tracking-[-0.03em]"
        />
        {label && d.labelFont ? (
          <span
            style={{
              fontSize: d.labelFont,
              marginTop: size === "lg" ? 4 : 2,
              color: toneText("neutral"),
            }}
          >
            {label}
          </span>
        ) : null}
      </div>
    </div>
  );
}
