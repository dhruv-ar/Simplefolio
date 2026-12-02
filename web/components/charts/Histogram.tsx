"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { curveBasis } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { area as areaPath, line as linePath } from "@visx/shape";
import { formatPct } from "@/lib/format";
import { toneText, type Tone } from "@/lib/tone";
import { ChartSvg, labelStyle, useChartHeight, useChartMotion } from "./internal";
import { chartTheme } from "./theme";

export interface HistogramBin {
  /** Bin center, e.g. a daily return of 0.02. */
  x: number;
  /** Share of days in this bin for the stock (any consistent unit). */
  stock: number;
  /** Share of days in this bin for the market. */
  market?: number;
}

export interface HistogramProps {
  bins: HistogramBin[];
  /** e.g. "NVIDIA" */
  stockLabel: string;
  /** e.g. "S&P 500" */
  marketLabel?: string;
  /** Color of the stock's curve. Default "accent". */
  tone?: Tone;
  format?: (x: number) => string;
  /** Default 200. Grows in the full-screen view. */
  height?: number;
  ariaLabel?: string;
  description?: string;
}

/** Smooth distribution of daily moves: the stock in color, the market in gray. */
export function Histogram({
  bins,
  stockLabel,
  marketLabel = "S&P 500",
  tone = "accent",
  format = (v) => formatPct(v, { digits: 0, sign: true }),
  height = 200,
  ariaLabel,
  description,
}: HistogramProps) {
  const h = useChartHeight(height);
  const animate = useChartMotion();
  const uid = useId().replace(/:/g, "");
  const color = chartTheme.color.tone(tone);
  const hasMarket = bins.some((b) => b.market !== undefined);

  const spread = (key: "stock" | "market") => {
    const total = bins.reduce((s, b) => s + (b[key] ?? 0), 0) || 1;
    const mean = bins.reduce((s, b) => s + b.x * (b[key] ?? 0), 0) / total;
    return Math.sqrt(bins.reduce((s, b) => s + (b[key] ?? 0) * (b.x - mean) ** 2, 0) / total);
  };
  const summary =
    description ??
    `Daily moves range from ${format(bins[0]?.x ?? 0)} to ${format(bins[bins.length - 1]?.x ?? 0)}. ` +
      `A typical daily move for ${stockLabel} is about ${formatPct(spread("stock"), { digits: 1 })}` +
      (hasMarket
        ? `, compared with about ${formatPct(spread("market"), { digits: 1 })} for the ${marketLabel}.`
        : ".");

  return (
    <ChartSvg
      height={h}
      ariaLabel={ariaLabel ?? `How much ${stockLabel} moves in a day`}
      description={summary}
    >
      {(width) => {
        const m = { top: 20, bottom: 24, side: 2 };
        const ih = h - m.top - m.bottom;
        const x = scaleLinear<number>({
          domain: [bins[0].x, bins[bins.length - 1].x],
          range: [m.side, width - m.side],
        });
        const maxY = Math.max(...bins.map((b) => Math.max(b.stock, b.market ?? 0)), 1e-9);
        const y = scaleLinear<number>({ domain: [0, maxY * 1.05], range: [m.top + ih, m.top] });
        const lineOf = (key: "stock" | "market") =>
          linePath<HistogramBin>({ x: (d) => x(d.x), y: (d) => y(d[key] ?? 0), curve: curveBasis })(
            bins,
          ) ?? "";
        const areaOf = (key: "stock" | "market") =>
          areaPath<HistogramBin>({
            x: (d) => x(d.x),
            y0: m.top + ih,
            y1: (d) => y(d[key] ?? 0),
            curve: curveBasis,
          })(bins) ?? "";

        const peak = (key: "stock" | "market") =>
          bins.reduce((best, b) => ((b[key] ?? 0) > (best[key] ?? 0) ? b : best), bins[0]);
        const mPeak = peak("market");
        // Label the stock on its right shoulder, where it is wider than the market.
        const sMax = peak("stock").stock;
        const shoulder =
          bins.find(
            (b) => b.x > peak("stock").x && b.stock <= sMax * 0.42 && b.stock > (b.market ?? 0),
          ) ?? bins[Math.floor(bins.length * 0.72)];
        const shoulderX = Math.min(x(shoulder.x) + 8, width - 6);
        const ticks = [bins[0].x, 0, bins[bins.length - 1].x].filter(
          (t, i, a) => t >= bins[0].x && t <= bins[bins.length - 1].x && a.indexOf(t) === i,
        );

        return (
          <g>
            <defs>
              <linearGradient id={`hist-${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity={0.3} />
                <stop offset="1" stopColor={color} stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <line
              x1={m.side}
              x2={width - m.side}
              y1={m.top + ih}
              y2={m.top + ih}
              stroke={chartTheme.color.grid}
            />
            {x(0) > m.side && x(0) < width - m.side ? (
              <line
                x1={x(0)}
                x2={x(0)}
                y1={m.top}
                y2={m.top + ih}
                stroke={chartTheme.color.label}
                strokeOpacity={0.4}
                strokeDasharray={chartTheme.stroke.dot}
                strokeLinecap="round"
              />
            ) : null}
            <motion.g
              initial={{ scaleY: animate ? 0 : 1, opacity: animate ? 0 : 1 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{
                duration: animate ? chartTheme.motion.grow : 0,
                ease: chartTheme.motion.ease,
              }}
              style={{
                transformBox: "view-box",
                transformOrigin: `${width / 2}px ${m.top + ih}px`,
              }}
            >
              {hasMarket ? (
                <>
                  <path d={areaOf("market")} fill={chartTheme.color.compare} opacity={0.14} />
                  <path
                    d={lineOf("market")}
                    fill="none"
                    stroke={chartTheme.color.compare}
                    strokeWidth={chartTheme.stroke.soft}
                  />
                </>
              ) : null}
              <path d={areaOf("stock")} fill={`url(#hist-${uid})`} />
              <path
                d={lineOf("stock")}
                fill="none"
                stroke={color}
                strokeWidth={chartTheme.stroke.line}
                strokeLinecap="round"
              />
            </motion.g>
            {hasMarket ? (
              <text
                x={x(mPeak.x) + 10}
                y={Math.max(12, y(mPeak.market ?? 0) + 4)}
                fill={chartTheme.color.label}
                style={labelStyle(chartTheme.font.tick)}
              >
                {marketLabel}
              </text>
            ) : null}
            <text
              x={shoulderX}
              y={y(shoulder.stock) - 8}
              textAnchor={shoulderX > width - 90 ? "end" : "start"}
              fill={toneText(tone)}
              style={{ ...labelStyle(chartTheme.font.tick), fontWeight: 600 }}
            >
              {stockLabel}
            </text>
            <g
              aria-hidden="true"
              fill={chartTheme.color.label}
              style={{ fontSize: chartTheme.font.tick, fontVariantNumeric: "tabular-nums" }}
            >
              {ticks.map((t, i) => (
                <text
                  key={t}
                  x={x(t)}
                  y={h - 6}
                  textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}
                >
                  {t === 0 ? "No change" : format(t)}
                </text>
              ))}
            </g>
          </g>
        );
      }}
    </ChartSvg>
  );
}
