"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { curveMonotoneX } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { line as linePath } from "@visx/shape";
import { Icon } from "@/components/ui/Icon";
import { dateToMs, formatDateShort, formatMoney } from "@/lib/format";
import { toneIcon, toneText, toneTint, toneWord, type Tone } from "@/lib/tone";
import { ChartSvg, clamp, extent, motionKey, useChartMotion, type SeriesPoint } from "./internal";
import { chartTheme } from "./theme";

/* -------------------------------------------------------------------------- */
/* TrendArrow                                                                  */
/* -------------------------------------------------------------------------- */

export interface TrendArrowProps {
  direction: "up" | "flat" | "down";
  /** Defaults to green for up, gray for flat, red for down. */
  tone?: Tone;
  /** Width in px. Height is half the width. Default 72. */
  size?: number;
  ariaLabel?: string;
}

/** A short trend line that ends in an arrowhead: up, flat or down. */
export function TrendArrow({ direction, tone, size = 72, ariaLabel }: TrendArrowProps) {
  const animate = useChartMotion();
  const t: Tone =
    tone ?? (direction === "up" ? "positive" : direction === "down" ? "negative" : "neutral");
  const color = t === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(t);
  const w = 72;
  const h = 36;
  const d =
    direction === "up"
      ? "M4 29 C 14 29, 16 20, 25 21 S 36 25, 44 15 S 55 9, 64 7"
      : direction === "down"
        ? "M4 7 C 14 7, 16 16, 25 15 S 36 11, 44 21 S 55 27, 64 29"
        : "M4 18 C 12 12, 18 12, 26 18 S 40 24, 48 18 S 58 16, 64 18";
  const head =
    direction === "up"
      ? "M56 5 L65 6.5 L61 15"
      : direction === "down"
        ? "M56 31 L65 29.5 L61 21"
        : "M58 12 L65 18 L58 24";
  const word =
    direction === "up" ? "Trending up" : direction === "down" ? "Trending down" : "Moving sideways";
  return (
    <svg
      width={size}
      height={size / 2}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={ariaLabel ?? word}
      style={{ display: "block", flexShrink: 0 }}
    >
      <motion.path
        key={motionKey(animate, "line")}
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        initial={{ pathLength: animate ? 0 : 1 }}
        animate={{ pathLength: 1 }}
        transition={{
          duration: animate ? chartTheme.motion.grow : 0,
          ease: chartTheme.motion.ease,
        }}
      />
      <motion.path
        key={motionKey(animate, "head")}
        d={head}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ opacity: animate ? 0 : 1 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2, delay: animate ? chartTheme.motion.grow * 0.85 : 0 }}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* HealthDots                                                                  */
/* -------------------------------------------------------------------------- */

export interface HealthDot {
  /** e.g. "Growth", "Profit", "Debt", "Cash flow". */
  label: string;
  tone: Tone;
  /** Plain status word for the text alternative, e.g. "strong". Defaults from the tone. */
  status?: string;
}

export interface HealthDotsProps {
  items: HealthDot[];
  /** Hide the labels under the dots. The text alternative still names each one. */
  compact?: boolean;
}

/** Small labeled dots, each with an icon as well as a color. */
export function HealthDots({ items, compact = false }: HealthDotsProps) {
  const animate = useChartMotion();
  const summary = items.map((it) => `${it.label}: ${it.status ?? toneWord[it.tone]}`).join(", ");
  return (
    <div
      role="img"
      aria-label={summary}
      className={compact ? "flex items-start gap-1.5" : "flex items-start gap-3"}
    >
      {items.map((it, i) => (
        <motion.div
          key={motionKey(animate, it.label)}
          aria-hidden="true"
          className="flex min-w-0 flex-col items-center gap-1.5"
          initial={{ opacity: animate ? 0 : 1, scale: animate ? 0.6 : 1 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            duration: animate ? 0.3 : 0,
            delay: animate ? i * 0.07 : 0,
            ease: chartTheme.motion.ease,
          }}
        >
          <span
            className={`inline-flex items-center justify-center rounded-full ${compact ? "h-6 w-6" : "h-7 w-7"}`}
            style={{ background: toneTint(it.tone), color: toneText(it.tone) }}
            title={`${it.label}: ${it.status ?? toneWord[it.tone]}`}
          >
            <Icon name={toneIcon[it.tone]} size={compact ? 12 : 14} strokeWidth={2.4} />
          </span>
          {compact ? null : (
            <span className="text-ink-3 text-[11px] leading-none whitespace-nowrap">
              {it.label}
            </span>
          )}
        </motion.div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Wave                                                                        */
/* -------------------------------------------------------------------------- */

export interface WaveProps {
  /** 0 is a calm ripple, 1 is a wild sea. */
  amplitude: number;
  tone?: Tone;
  /** Default 96. */
  width?: number;
  /** Default 36. */
  height?: number;
  /** Keep the wave gently drifting. Off by default; always off under reduced motion. */
  drift?: boolean;
  ariaLabel?: string;
}

/** A wave whose height and choppiness match how bumpy the stock is. */
export function Wave({
  amplitude,
  tone = "accent",
  width = 96,
  height = 36,
  drift = false,
  ariaLabel,
}: WaveProps) {
  const animate = useChartMotion();
  const uid = useId().replace(/:/g, "");
  const a = clamp(amplitude, 0, 1);
  const amp = 2 + a * (height / 2 - 5);
  const wavelength = 44 - a * 22;
  const color = tone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(tone);
  const mid = height / 2;
  let d = `M${-wavelength} ${mid}`;
  for (let x = -wavelength; x < width + wavelength * 2; x += wavelength) {
    d += ` q ${wavelength / 4} ${-amp}, ${wavelength / 2} 0 t ${wavelength / 2} 0`;
  }
  const word = a < 0.25 ? "Calm" : a < 0.5 ? "Normal" : a < 0.75 ? "Bumpy" : "Very bumpy";
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel ?? `${word} ride`}
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <clipPath id={`wave-${uid}`}>
          <motion.rect
            key={motionKey(animate)}
            x={0}
            y={0}
            height={height}
            rx={4}
            initial={{ width: animate ? 0 : width }}
            animate={{ width }}
            transition={{
              duration: animate ? chartTheme.motion.grow : 0,
              ease: chartTheme.motion.ease,
            }}
          />
        </clipPath>
      </defs>
      <g clipPath={`url(#wave-${uid})`}>
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
          className={drift ? "wave-anim" : undefined}
          style={
            drift
              ? ({
                  "--wave-shift": `${wavelength}px`,
                  animation: `plainly-wave ${(3.4 - a * 1.9).toFixed(2)}s linear infinite`,
                } as React.CSSProperties)
              : undefined
          }
        />
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* ShrinkBar                                                                   */
/* -------------------------------------------------------------------------- */

export interface ShrinkBarProps {
  /** Starting amount, e.g. 1000. */
  from: number;
  /** Amount left after a rough stretch, e.g. 880. */
  to: number;
  /** Default "Today". */
  fromLabel?: string;
  /** Default "After a rough month". */
  toLabel?: string;
  format?: (v: number) => string;
  /** Color of the part that is lost. Default "negative". */
  tone?: Tone;
}

/** $1,000 shrinking to a smaller amount, to show risk in dollars. */
export function ShrinkBar({
  from,
  to,
  fromLabel = "Today",
  toLabel = "After a rough month",
  format = (v) => formatMoney(v, { cents: false }),
  tone = "negative",
}: ShrinkBarProps) {
  const animate = useChartMotion();
  const kept = clamp(to / (from || 1), 0, 1);
  const lost = from - to;
  return (
    <div
      role="img"
      aria-label={`${fromLabel}: ${format(from)}. ${toLabel}: ${format(to)}, which is ${format(lost)} less.`}
      className="w-full"
    >
      <div aria-hidden="true" className="grid gap-3">
        <div>
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-ink-2">{fromLabel}</span>
            <span className="tabular text-ink font-semibold">{format(from)}</span>
          </div>
          <div
            className="mt-1.5 h-3.5 rounded-full"
            style={{ background: chartTheme.color.compare, opacity: 0.7 }}
          />
        </div>
        <div>
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-ink-2">{toLabel}</span>
            <span className="tabular text-ink font-semibold">{format(to)}</span>
          </div>
          <div className="relative mt-1.5 flex h-3.5 gap-[3px]">
            <motion.div
              key={motionKey(animate)}
              className="rounded-full"
              initial={{ width: animate ? "100%" : `${kept * 100}%` }}
              animate={{ width: `${kept * 100}%` }}
              transition={{
                duration: animate ? chartTheme.motion.draw : 0,
                delay: animate ? 0.15 : 0,
                ease: chartTheme.motion.ease,
              }}
              style={{ background: chartTheme.color.compare, opacity: 0.7 }}
            />
            <div
              className="min-w-0 flex-1 rounded-full"
              style={{
                background: `repeating-linear-gradient(-45deg, ${chartTheme.color.tone(tone)} 0 3px, transparent 3px 6px)`,
                opacity: 0.75,
              }}
            />
          </div>
          <div
            className="tabular mt-1.5 text-right text-[13px] font-semibold"
            style={{ color: toneText(tone) }}
          >
            −{format(lost)}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SentimentStrip                                                              */
/* -------------------------------------------------------------------------- */

export type Sentiment = "positive" | "neutral" | "negative";

export interface SentimentItem {
  /** "YYYY-MM-DD" */
  t: string;
  sentiment: Sentiment;
  /** Headline, used in the tooltip and the text alternative. */
  title?: string;
}

export interface SentimentStripProps {
  /** About 30 days of prices. */
  prices: SeriesPoint[];
  items: SentimentItem[];
  /** Default 104. */
  height?: number;
  ariaLabel?: string;
}

const sentimentTone: Record<Sentiment, Tone> = {
  positive: "positive",
  neutral: "neutral",
  negative: "negative",
};

/** News dots on a timeline under a mini price line. Shape and color both show the tone of the news. */
export function SentimentStrip({ prices, items, height = 104, ariaLabel }: SentimentStripProps) {
  const animate = useChartMotion();
  const counts = { positive: 0, neutral: 0, negative: 0 };
  items.forEach((it) => counts[it.sentiment]++);
  const summary = `${counts.positive} positive, ${counts.neutral} neutral and ${counts.negative} negative news stories${
    prices.length
      ? ` between ${formatDateShort(prices[0].t)} and ${formatDateShort(prices[prices.length - 1].t)}`
      : ""
  }.`;

  if (prices.length < 2) {
    return (
      <div className="text-ink-3 text-small" role="img" aria-label={ariaLabel ?? "News timeline"}>
        We do not have enough data for this yet.
      </div>
    );
  }

  return (
    <ChartSvg
      height={height}
      ariaLabel={ariaLabel ?? "News and price over the last 30 days"}
      description={summary}
    >
      {(width) => {
        const dotsH = 26;
        const bottom = 20;
        const lineH = height - dotsH - bottom - 6;
        const t0 = dateToMs(prices[0].t);
        const t1 = dateToMs(prices[prices.length - 1].t);
        const x = scaleLinear<number>({ domain: [t0, t1], range: [8, width - 8] });
        const [lo, hi] = extent(prices.map((p) => p.v));
        const y = scaleLinear<number>({ domain: [lo, hi], range: [lineH, 6] });
        const d =
          linePath<SeriesPoint>({
            x: (p) => x(dateToMs(p.t)),
            y: (p) => y(p.v),
            curve: curveMonotoneX,
          })(prices) ?? "";
        const priceAt = (ms: number) => {
          let best = prices[0];
          let bd = Infinity;
          for (const p of prices) {
            const dd = Math.abs(dateToMs(p.t) - ms);
            if (dd < bd) {
              bd = dd;
              best = p;
            }
          }
          return best.v;
        };
        const railY = lineH + 6 + dotsH / 2;
        const seen = new Map<string, number>();
        return (
          <g>
            <path
              d={d}
              fill="none"
              stroke={chartTheme.color.ink}
              strokeOpacity={0.7}
              strokeWidth={chartTheme.stroke.soft}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line
              x1={8}
              x2={width - 8}
              y1={railY}
              y2={railY}
              stroke={chartTheme.color.grid}
              strokeWidth={1}
            />
            {items.map((it, i) => {
              const ms = clamp(dateToMs(it.t), t0, t1);
              const cx = x(ms);
              const n = seen.get(it.t) ?? 0;
              seen.set(it.t, n + 1);
              const cy = railY + (n === 0 ? 0 : n % 2 === 1 ? -9 : 9);
              const tone = sentimentTone[it.sentiment];
              const fill =
                tone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(tone);
              const shape =
                it.sentiment === "positive" ? (
                  <path
                    d={`M${cx} ${cy - 5.5} L${cx + 5.5} ${cy + 4.5} L${cx - 5.5} ${cy + 4.5} Z`}
                    fill={fill}
                    stroke={chartTheme.color.halo}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                ) : it.sentiment === "negative" ? (
                  <path
                    d={`M${cx} ${cy + 5.5} L${cx + 5.5} ${cy - 4.5} L${cx - 5.5} ${cy - 4.5} Z`}
                    fill={fill}
                    stroke={chartTheme.color.halo}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    fill={fill}
                    stroke={chartTheme.color.halo}
                    strokeWidth={1.5}
                  />
                );
              return (
                <motion.g
                  key={`${it.t}-${i}`}
                  initial={{ opacity: animate ? 0 : 1 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25, delay: animate ? 0.1 + i * 0.04 : 0 }}
                >
                  <title>{`${formatDateShort(it.t)}: ${it.sentiment} news${it.title ? `. ${it.title}` : ""}`}</title>
                  <line
                    x1={cx}
                    x2={cx}
                    y1={y(priceAt(ms)) + 3}
                    y2={railY - 8}
                    stroke={fill}
                    strokeOpacity={0.45}
                    strokeWidth={1}
                    strokeDasharray="1 4"
                    strokeLinecap="round"
                  />
                  {shape}
                </motion.g>
              );
            })}
            <g
              aria-hidden="true"
              fill={chartTheme.color.label}
              style={{ fontSize: chartTheme.font.tick }}
            >
              <text x={8} y={height - 4}>
                {formatDateShort(prices[0].t)}
              </text>
              <text x={width - 8} y={height - 4} textAnchor="end">
                {formatDateShort(prices[prices.length - 1].t)}
              </text>
            </g>
          </g>
        );
      }}
    </ChartSvg>
  );
}
