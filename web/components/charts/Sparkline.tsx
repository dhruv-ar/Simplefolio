"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { curveMonotoneX } from "@visx/curve";
import { line as linePath, area as areaPath } from "@visx/shape";
import { toneForChange, type Tone } from "@/lib/tone";
import { extent, motionKey, useChartMotion, useMeasure, type SeriesPoint } from "./internal";
import { chartTheme } from "./theme";

export interface SparklineProps {
  /** Values oldest first, or time series points. */
  data: number[] | SeriesPoint[];
  /** "auto" is green when it ends higher than it started, red when lower. Default "auto". */
  tone?: Tone | "auto";
  /** Width in px, or "fluid" to fill the container. Default 96. */
  width?: number | "fluid";
  /** Default 32. */
  height?: number;
  /** Soft gradient under the line. Default false. */
  area?: boolean;
  /** Text alternative, e.g. "Up 38% over the past year". Decorative when omitted. */
  ariaLabel?: string;
}

/** Tiny trend line with no axes. */
export function Sparkline({
  data,
  tone = "auto",
  width = 96,
  height = 32,
  area = false,
  ariaLabel,
}: SparklineProps) {
  const [ref, measured] = useMeasure<HTMLDivElement>();
  const animate = useChartMotion();
  const uid = useId().replace(/:/g, "");
  const values = (data as Array<number | SeriesPoint>).map((d) =>
    typeof d === "number" ? d : d.v,
  );
  const w = width === "fluid" ? measured : width;
  const resolved: Tone =
    tone === "auto"
      ? values.length > 1
        ? toneForChange(values[values.length - 1] - values[0])
        : "neutral"
      : tone;
  const color = resolved === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(resolved);

  let content: React.ReactNode = null;
  if (w > 0 && values.length > 1) {
    const pad = 3;
    const [lo, hi] = extent(values);
    const px = (i: number) => pad + (i / (values.length - 1)) * (w - pad * 2 - 2);
    const py = (v: number) => height - pad - ((v - lo) / (hi - lo)) * (height - pad * 2);
    const pts = values.map((v, i) => [px(i), py(v)] as [number, number]);
    const d =
      linePath<[number, number]>({ x: (p) => p[0], y: (p) => p[1], curve: curveMonotoneX })(pts) ??
      "";
    const a = area
      ? (areaPath<[number, number]>({
          x: (p) => p[0],
          y0: height,
          y1: (p) => p[1],
          curve: curveMonotoneX,
        })(pts) ?? "")
      : "";
    const end = pts[pts.length - 1];
    content = (
      <svg
        width={w}
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        role={ariaLabel ? "img" : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : true}
        style={{ display: "block", overflow: "visible" }}
      >
        <defs>
          <linearGradient id={`spark-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.2} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
          <clipPath id={`spark-clip-${uid}`}>
            <motion.rect
              key={motionKey(animate)}
              x={0}
              y={-4}
              height={height + 8}
              initial={{ width: animate ? 0 : w + 4 }}
              animate={{ width: w + 4 }}
              transition={{
                duration: animate ? chartTheme.motion.grow : 0,
                ease: chartTheme.motion.ease,
              }}
            />
          </clipPath>
        </defs>
        <g clipPath={`url(#spark-clip-${uid})`}>
          {area ? <path d={a} fill={`url(#spark-${uid})`} /> : null}
          <path
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={chartTheme.stroke.line}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={end[0]} cy={end[1]} r={2.5} fill={color} />
        </g>
      </svg>
    );
  }

  return (
    <div ref={ref} style={{ width: width === "fluid" ? "100%" : width, height, flexShrink: 0 }}>
      {content}
    </div>
  );
}
