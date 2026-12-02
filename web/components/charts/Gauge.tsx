"use client";

import { motion } from "motion/react";
import { arc } from "@visx/shape";
import { toneText, type Tone } from "@/lib/tone";
import { clamp, motionKey, useChartMotion } from "./internal";
import { chartTheme } from "./theme";

export interface GaugeSegment {
  label: string;
  tone: Tone;
}

export interface GaugeProps {
  /** Needle position from 0 (far left) to 1 (far right). */
  value: number;
  /** Left to right. Default: Cheap, Fair, Pricey, Very pricey. */
  segments?: GaugeSegment[];
  /** Width in px. Default 200. Use about 96 with `compact` inside small cards. */
  size?: number;
  /** Hide the text labels and show only the dial. */
  compact?: boolean;
  ariaLabel?: string;
}

export const defaultGaugeSegments: GaugeSegment[] = [
  { label: "Cheap", tone: "positive" },
  { label: "Fair", tone: "fair" },
  { label: "Pricey", tone: "caution" },
  { label: "Very pricey", tone: "negative" },
];

/**
 * Semicircle dial with a needle. Only the segment under the needle is colored,
 * so the dial stays calm and the answer is still obvious.
 */
export function Gauge({
  value,
  segments = defaultGaugeSegments,
  size = 200,
  compact = false,
  ariaLabel,
}: GaugeProps) {
  const animate = useChartMotion();
  const v = clamp(value, 0, 1);
  const n = segments.length;
  const activeIndex = Math.min(n - 1, Math.floor(v * n));
  const active = segments[activeIndex];

  const thickness = Math.max(6, Math.round(size * 0.075));
  const pad = 2;
  const r = size / 2 - pad;
  const cx = size / 2;
  const cy = r + pad;
  const labelH = compact ? 4 : 44;
  const height = cy + labelH;
  const gen = arc<number>({
    innerRadius: r - thickness,
    outerRadius: r,
    cornerRadius: thickness / 2,
    padAngle: 0.05,
  });
  const a0 = -Math.PI / 2;
  const step = Math.PI / n;
  const angle = -90 + v * 180;
  const needleLen = r - thickness - Math.max(5, size * 0.05);

  return (
    <svg
      width={size}
      height={height}
      viewBox={`0 0 ${size} ${height}`}
      role="img"
      aria-label={`${ariaLabel ?? "Price gauge"}: ${active.label}. The scale runs from ${segments[0].label} to ${segments[n - 1].label}.`}
      style={{ display: "block", maxWidth: "100%", overflow: "visible" }}
    >
      <g transform={`translate(${cx} ${cy})`}>
        {segments.map((s, i) => (
          <path
            key={s.label}
            d={gen.startAngle(a0 + i * step).endAngle(a0 + (i + 1) * step)(i) ?? ""}
            fill={i === activeIndex ? chartTheme.color.tone(s.tone) : chartTheme.color.track}
          />
        ))}
        <motion.g
          key={motionKey(animate)}
          initial={{ rotate: animate ? -90 : angle }}
          animate={{ rotate: angle }}
          transition={{
            duration: animate ? chartTheme.motion.ring : 0,
            ease: chartTheme.motion.ease,
          }}
          style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
        >
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={-needleLen}
            stroke={chartTheme.color.ink}
            strokeWidth={Math.max(2, size * 0.014)}
            strokeLinecap="round"
          />
        </motion.g>
        <circle r={Math.max(3.5, size * 0.03)} fill={chartTheme.color.ink} />
      </g>
      {compact ? null : (
        <g aria-hidden="true">
          <text
            x={cx}
            y={cy + 24}
            textAnchor="middle"
            fill={toneText(active.tone)}
            style={{ fontSize: 15, fontWeight: 600 }}
          >
            {active.label}
          </text>
          <text
            x={pad}
            y={cy + 40}
            fill={chartTheme.color.label}
            style={{ fontSize: chartTheme.font.tick }}
          >
            {segments[0].label}
          </text>
          <text
            x={size - pad}
            y={cy + 40}
            textAnchor="end"
            fill={chartTheme.color.label}
            style={{ fontSize: chartTheme.font.tick }}
          >
            {segments[n - 1].label}
          </text>
        </g>
      )}
    </svg>
  );
}
