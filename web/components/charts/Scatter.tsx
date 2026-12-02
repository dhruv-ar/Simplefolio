"use client";

import { motion } from "motion/react";
import { scaleLinear } from "@visx/scale";
import { formatPct } from "@/lib/format";
import { toneText, type Tone } from "@/lib/tone";
import {
  ChartSvg,
  extent,
  labelStyle,
  textWidth,
  useChartHeight,
  useChartMotion,
} from "./internal";
import { chartTheme } from "./theme";

export interface ScatterPoint {
  /** Shown next to the bubble, e.g. a ticker. */
  label: string;
  x: number;
  y: number;
  tone?: Tone;
  /** Relative bubble size from 0 to 1. Default 0.5. */
  size?: number;
}

export interface ScatterProps {
  points: ScatterPoint[];
  /** Plain words for the x direction, e.g. "Bumpier". */
  xCaption: string;
  /** Plain words for the y direction, e.g. "Higher return". */
  yCaption: string;
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  /** Softly shade the corner where you would want to be, with a label. */
  sweetSpot?: { corner: "top-left" | "top-right" | "bottom-left" | "bottom-right"; label?: string };
  /** Default 260. Grows in the full-screen view. */
  height?: number;
  ariaLabel?: string;
  description?: string;
}

/** Labeled bubbles on two plain-word axes, used for risk vs. return. */
export function Scatter({
  points,
  xCaption,
  yCaption,
  formatX = (v) => formatPct(v, { digits: 0 }),
  formatY = (v) => formatPct(v, { digits: 0, sign: true }),
  sweetSpot,
  height = 260,
  ariaLabel,
  description,
}: ScatterProps) {
  const h = useChartHeight(height);
  const animate = useChartMotion();
  const summary =
    description ??
    points
      .map(
        (p) =>
          `${p.label}: ${xCaption.toLowerCase()} ${formatX(p.x)}, ${yCaption.toLowerCase()} ${formatY(p.y)}`,
      )
      .join(". ") + ".";

  return (
    <ChartSvg
      height={h}
      ariaLabel={ariaLabel ?? `${yCaption} compared with ${xCaption}`}
      description={summary}
    >
      {(width) => {
        const m = { top: 26, right: 12, bottom: 30, left: 12 };
        const iw = width - m.left - m.right;
        const ih = h - m.top - m.bottom;
        const [x0, x1] = extent(points.map((p) => p.x));
        const [y0, y1] = extent(points.map((p) => p.y));
        const xp = (x1 - x0) * 0.28;
        const yp = (y1 - y0) * 0.28;
        const x = scaleLinear<number>({ domain: [x0 - xp, x1 + xp], range: [m.left, m.left + iw] });
        const y = scaleLinear<number>({ domain: [y0 - yp, y1 + yp], range: [m.top + ih, m.top] });
        const midX = m.left + iw / 2;
        const midY = m.top + ih / 2;
        const corner = sweetSpot?.corner;
        const sx = corner?.includes("left") ? m.left : midX;
        const sy = corner?.includes("top") ? m.top : midY;
        const zeroY = y0 - yp < 0 && y1 + yp > 0 ? y(0) : null;

        return (
          <g>
            {sweetSpot ? (
              <g>
                <rect
                  x={sx}
                  y={sy}
                  width={iw / 2}
                  height={ih / 2}
                  rx={14}
                  fill={chartTheme.color.tone("positive")}
                  opacity={0.1}
                />
                {sweetSpot.label ? (
                  <text
                    x={corner?.includes("left") ? sx + 10 : sx + iw / 2 - 10}
                    y={corner?.includes("top") ? sy + 18 : sy + ih / 2 - 10}
                    textAnchor={corner?.includes("left") ? "start" : "end"}
                    fill={toneText("positive")}
                    style={{ fontSize: chartTheme.font.tick, fontWeight: 600 }}
                  >
                    {sweetSpot.label}
                  </text>
                ) : null}
              </g>
            ) : null}
            <line
              x1={m.left}
              x2={m.left + iw}
              y1={m.top + ih}
              y2={m.top + ih}
              stroke={chartTheme.color.grid}
            />
            <line
              x1={m.left}
              x2={m.left}
              y1={m.top}
              y2={m.top + ih}
              stroke={chartTheme.color.grid}
            />
            {zeroY !== null ? (
              <line
                x1={m.left}
                x2={m.left + iw}
                y1={zeroY}
                y2={zeroY}
                stroke={chartTheme.color.label}
                strokeOpacity={0.5}
                strokeDasharray={chartTheme.stroke.dot}
                strokeLinecap="round"
              />
            ) : null}
            <g
              aria-hidden="true"
              fill={chartTheme.color.label}
              style={{ fontSize: chartTheme.font.tick, fontWeight: 500 }}
            >
              <text x={m.left} y={14}>
                ↑ {yCaption}
              </text>
              <text x={m.left + iw} y={h - 8} textAnchor="end">
                {xCaption} →
              </text>
            </g>
            {points.map((p, i) => {
              const cx = x(p.x);
              const cy = y(p.y);
              const r = 7 + (p.size ?? 0.5) * 12;
              const tone = p.tone ?? "accent";
              const text = p.label;
              const tw = textWidth(text, 12);
              const right = cx + r + 6 + tw < m.left + iw;
              return (
                <motion.g
                  key={p.label}
                  initial={{ opacity: animate ? 0 : 1, scale: animate ? 0.6 : 1 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    duration: animate ? chartTheme.motion.grow : 0,
                    delay: animate ? i * 0.07 : 0,
                    ease: chartTheme.motion.ease,
                  }}
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                >
                  <title>{`${p.label}: ${xCaption.toLowerCase()} ${formatX(p.x)}, ${yCaption.toLowerCase()} ${formatY(p.y)}`}</title>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={
                      tone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(tone)
                    }
                    fillOpacity={0.22}
                    stroke={
                      tone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(tone)
                    }
                    strokeWidth={chartTheme.stroke.line}
                  />
                  <text
                    x={right ? cx + r + 6 : cx - r - 6}
                    y={cy - 1}
                    textAnchor={right ? "start" : "end"}
                    fill={chartTheme.color.ink}
                    style={{ ...labelStyle(13), fontWeight: 600 }}
                  >
                    {text}
                  </text>
                  <text
                    x={right ? cx + r + 6 : cx - r - 6}
                    y={cy + 13}
                    textAnchor={right ? "start" : "end"}
                    fill={chartTheme.color.label}
                    style={labelStyle(chartTheme.font.tick)}
                  >
                    {formatY(p.y)}
                  </text>
                </motion.g>
              );
            })}
          </g>
        );
      }}
    </ChartSvg>
  );
}
