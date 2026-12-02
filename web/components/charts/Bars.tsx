"use client";

import { motion } from "motion/react";
import { scaleBand, scaleLinear } from "@visx/scale";
import { formatCompactMoney } from "@/lib/format";
import { toneText, type Tone } from "@/lib/tone";
import {
  ChartSvg,
  clamp,
  motionKey,
  textWidth,
  useChartHeight,
  useChartMotion,
  useMeasure,
} from "./internal";
import { chartTheme } from "./theme";

/** Bar path with rounded corners on the end away from the baseline. */
function barPath(x: number, w: number, yBase: number, yEnd: number, r: number): string {
  const up = yEnd <= yBase;
  const hgt = Math.abs(yBase - yEnd);
  const rr = Math.min(r, w / 2, hgt);
  if (hgt < 0.5) return "";
  if (up) {
    return `M${x},${yBase} L${x},${yEnd + rr} Q${x},${yEnd} ${x + rr},${yEnd} L${x + w - rr},${yEnd} Q${x + w},${yEnd} ${x + w},${yEnd + rr} L${x + w},${yBase} Z`;
  }
  return `M${x},${yBase} L${x},${yEnd - rr} Q${x},${yEnd} ${x + rr},${yEnd} L${x + w - rr},${yEnd} Q${x + w},${yEnd} ${x + w},${yEnd - rr} L${x + w},${yBase} Z`;
}

export interface BarDatum {
  /** x label, e.g. "2024" or "Q3". */
  label: string;
  value: number;
  /** Second series drawn inside the bar, e.g. profit inside revenue. */
  overlay?: number;
  /** Text on top of the bar, e.g. a growth rate "+62%". Falls back to the value when `showValues` is on. */
  note?: string;
}

export interface BarSeriesProps {
  data: BarDatum[];
  /** Bar color. "sign" is green for positive and red for negative. Default "neutral" when there is an overlay, else "accent". */
  tone?: Tone | "sign";
  /** Overlay color. Default "positive". */
  overlayTone?: Tone;
  /** Name of the main series, e.g. "Revenue". Shown as an on-chart key when there is an overlay. */
  valueLabel?: string;
  /** Name of the overlay series, e.g. "Profit". */
  overlayLabel?: string;
  format?: (v: number) => string;
  /** Print each value on top when no `note` is given. Default true. */
  showValues?: boolean;
  /** Default 220. Grows in the full-screen view. */
  height?: number;
  ariaLabel?: string;
  description?: string;
}

/** Vertical bars with rounded tops, optional overlaid second series, labels on top and negative values. */
export function BarSeries({
  data,
  tone,
  overlayTone = "positive",
  valueLabel,
  overlayLabel,
  format = formatCompactMoney,
  showValues = true,
  height = 220,
  ariaLabel,
  description,
}: BarSeriesProps) {
  const h = useChartHeight(height);
  const animate = useChartMotion();
  const hasOverlay = data.some((d) => d.overlay !== undefined);
  const mainTone: Tone | "sign" = tone ?? (hasOverlay ? "neutral" : "accent");
  const showKey = hasOverlay && Boolean(valueLabel || overlayLabel);

  const summary =
    description ??
    data
      .map(
        (d) =>
          `${d.label}: ${valueLabel ? `${valueLabel} ` : ""}${format(d.value)}` +
          (d.overlay !== undefined
            ? `, ${overlayLabel ?? "second series"} ${format(d.overlay)}`
            : "") +
          (d.note ? ` (${d.note})` : ""),
      )
      .join(". ") + ".";

  return (
    <ChartSvg height={h} ariaLabel={ariaLabel ?? valueLabel ?? "Bar chart"} description={summary}>
      {(width) => {
        const top = (showKey ? 22 : 0) + 20;
        const vals = data.flatMap((d) =>
          d.overlay !== undefined ? [d.value, d.overlay] : [d.value],
        );
        const max = Math.max(0, ...vals);
        const min = Math.min(0, ...vals);
        // Negative bars carry their label underneath, so leave room for it.
        const axisH = 22;
        const bottom = axisH + (min < 0 ? 16 : 0);
        const innerH = h - top - bottom;
        const y = scaleLinear<number>({ domain: [min, max || 1], range: [top + innerH, top] });
        const xb = scaleBand<string>({
          domain: data.map((d) => d.label),
          range: [0, width],
          paddingInner: 0.32,
          paddingOuter: 0.08,
        });
        const bw = Math.min(56, xb.bandwidth());
        const step = xb.step();
        const y0 = y(0);
        const fills = (v: number) =>
          mainTone === "sign"
            ? chartTheme.color.tone(v >= 0 ? "positive" : "negative")
            : mainTone === "neutral"
              ? chartTheme.color.compare
              : chartTheme.color.tone(mainTone);
        const topText = data.map((d) => d.note ?? (showValues ? format(d.value) : ""));
        const widest = Math.max(
          ...topText.map((t) => textWidth(t, 11)),
          ...data.map((d) => textWidth(d.label, 11)),
        );
        const every = widest > step - 2 ? Math.ceil(widest / step) : 1;
        const show = (i: number) => (data.length - 1 - i) % every === 0;

        return (
          <g>
            {showKey ? (
              <g aria-hidden="true" style={{ fontSize: chartTheme.font.label, fontWeight: 500 }}>
                <rect
                  x={0}
                  y={3}
                  width={10}
                  height={10}
                  rx={3}
                  fill={fills(1)}
                  opacity={mainTone === "neutral" ? 0.55 : 1}
                />
                <text x={15} y={12} fill={chartTheme.color.label}>
                  {valueLabel}
                </text>
                <rect
                  x={15 + textWidth(valueLabel ?? "", 12) + 12}
                  y={3}
                  width={10}
                  height={10}
                  rx={3}
                  fill={chartTheme.color.tone(overlayTone)}
                />
                <text
                  x={15 + textWidth(valueLabel ?? "", 12) + 27}
                  y={12}
                  fill={toneText(overlayTone)}
                >
                  {overlayLabel}
                </text>
              </g>
            ) : null}
            {min < 0 ? (
              <line
                x1={0}
                x2={width}
                y1={y0}
                y2={y0}
                stroke={chartTheme.color.grid}
                strokeWidth={1}
              />
            ) : null}
            {data.map((d, i) => {
              const x = (xb(d.label) ?? 0) + (xb.bandwidth() - bw) / 2;
              const yEnd = y(d.value);
              const ow = bw * (hasOverlay ? 0.56 : 1);
              const labelY = d.value >= 0 ? yEnd - 6 : yEnd + 14;
              return (
                <g key={d.label}>
                  <motion.path
                    d={barPath(x, bw, y0, yEnd, chartTheme.radius.bar)}
                    fill={fills(d.value)}
                    opacity={mainTone === "neutral" ? 0.55 : 1}
                    initial={{ scaleY: animate ? 0 : 1 }}
                    animate={{ scaleY: 1 }}
                    transition={{
                      duration: animate ? chartTheme.motion.grow : 0,
                      delay: animate ? i * chartTheme.motion.stagger : 0,
                      ease: chartTheme.motion.ease,
                    }}
                    style={{ originX: 0.5, originY: d.value >= 0 ? 1 : 0 }}
                  />
                  {d.overlay !== undefined ? (
                    <motion.path
                      d={barPath(
                        x + (bw - ow) / 2,
                        ow,
                        y0,
                        y(d.overlay),
                        chartTheme.radius.barSmall,
                      )}
                      fill={chartTheme.color.tone(d.overlay >= 0 ? overlayTone : "negative")}
                      initial={{ scaleY: animate ? 0 : 1 }}
                      animate={{ scaleY: 1 }}
                      transition={{
                        duration: animate ? chartTheme.motion.grow : 0,
                        delay: animate ? 0.08 + i * chartTheme.motion.stagger : 0,
                        ease: chartTheme.motion.ease,
                      }}
                      style={{ originX: 0.5, originY: d.overlay >= 0 ? 1 : 0 }}
                    />
                  ) : null}
                  {show(i) && topText[i] ? (
                    <text
                      x={x + bw / 2}
                      y={clamp(labelY, 10, h - axisH - 4)}
                      textAnchor="middle"
                      fill={chartTheme.color.ink}
                      style={{
                        fontSize: chartTheme.font.tick,
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {topText[i]}
                    </text>
                  ) : null}
                  {show(i) ? (
                    <text
                      x={x + bw / 2}
                      y={h - 5}
                      textAnchor="middle"
                      fill={chartTheme.color.label}
                      style={{ fontSize: chartTheme.font.tick, fontVariantNumeric: "tabular-nums" }}
                    >
                      {d.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      }}
    </ChartSvg>
  );
}

export interface CompareBarDatum {
  label: string;
  /** null shows "No data". */
  value: number | null;
  /** The stock the page is about. Drawn in color; the others are gray. */
  highlight?: boolean;
}

export interface CompareBarsProps {
  data: CompareBarDatum[];
  format?: (v: number) => string;
  /** Color of the highlighted row. Default "accent". */
  tone?: Tone;
  ariaLabel?: string;
}

/** Horizontal rounded bars comparing a stock with its peers on one metric. */
export function CompareBars({
  data,
  format = (v) => v.toFixed(1),
  tone = "accent",
  ariaLabel,
}: CompareBarsProps) {
  const animate = useChartMotion();
  const nums = data
    .map((d) => d.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const max = Math.max(0, ...nums);
  const min = Math.min(0, ...nums);
  const span = max - min || 1;
  const zero = (0 - min) / span;
  const summary = data
    .map((d) => `${d.label}: ${d.value === null ? "no data" : format(d.value)}`)
    .join(". ");

  return (
    <div role="img" aria-label={`${ariaLabel ?? "Comparison"}. ${summary}.`} className="w-full">
      <div aria-hidden="true" className="grid gap-y-3">
        {data.map((d, i) => {
          const v = d.value;
          const left = v === null ? zero : Math.min(zero, (v - min) / span);
          const w = v === null ? 0 : Math.abs(v) / span;
          return (
            <div
              key={d.label}
              className="grid grid-cols-[minmax(72px,26%)_1fr_auto] items-center gap-x-3"
            >
              <span
                className={`truncate text-[14px] ${d.highlight ? "text-ink font-semibold" : "text-ink-2"}`}
              >
                {d.label}
              </span>
              <span className="relative block h-3">
                <span
                  className="absolute inset-0 rounded-full"
                  style={{ background: chartTheme.color.track, opacity: 0.6 }}
                />
                {v !== null ? (
                  <motion.span
                    key={motionKey(animate)}
                    className="absolute top-0 bottom-0 rounded-full"
                    initial={{ width: animate ? "0%" : `${Math.max(1.5, w * 100)}%` }}
                    animate={{ width: `${Math.max(1.5, w * 100)}%` }}
                    transition={{
                      duration: animate ? chartTheme.motion.grow : 0,
                      delay: animate ? i * chartTheme.motion.stagger : 0,
                      ease: chartTheme.motion.ease,
                    }}
                    style={{
                      left: `${left * 100}%`,
                      background: d.highlight
                        ? chartTheme.color.tone(tone)
                        : chartTheme.color.compare,
                    }}
                  />
                ) : null}
              </span>
              <span
                className={`tabular min-w-[3.2em] text-right text-[14px] ${d.highlight ? "font-semibold" : "text-ink-2"}`}
                style={d.highlight ? { color: toneText(tone) } : undefined}
              >
                {v === null ? "No data" : format(v)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface StackPart {
  label: string;
  value: number;
}

export interface StackColumn {
  /** e.g. "Cash" or "Debt". */
  label: string;
  parts: StackPart[];
  tone?: Tone;
}

export interface StackedPairProps {
  left: StackColumn;
  right: StackColumn;
  format?: (v: number) => string;
  /** Height of the tallest bar in px. Default 170. */
  height?: number;
  ariaLabel?: string;
}

/** Two stacked bars side by side on one scale, e.g. cash next to debt. */
export function StackedPair({
  left,
  right,
  format = formatCompactMoney,
  height = 170,
  ariaLabel,
}: StackedPairProps) {
  const animate = useChartMotion();
  const h = useChartHeight(height);
  const [ref, width] = useMeasure<HTMLDivElement>();
  const narrow = width > 0 && width < 420;
  const barW = narrow ? 36 : 56;
  // Room for the labels beside one bar; long labels wrap, so their height is estimated.
  const labelW = Math.max(60, (Math.max(width, 280) - (narrow ? 16 : 32)) / 2 - barW - 10);
  const totals = [left, right].map((c) => c.parts.reduce((s, p) => s + Math.max(0, p.value), 0));
  const max = Math.max(1e-9, ...totals);
  const summary = [left, right]
    .map(
      (c, i) =>
        `${c.label}: ${format(totals[i])} (${c.parts.map((p) => `${p.label} ${format(p.value)}`).join(", ")})`,
    )
    .join(". ");

  const column = (c: StackColumn, total: number, defTone: Tone, idx: number) => {
    const tone = c.tone ?? defTone;
    const barH = Math.max(6, (total / max) * h);
    // Stack bottom to top; label positions are nudged apart so two-line labels never collide.
    const segs = c.parts.filter((p) => p.value > 0);
    let acc = 0;
    const layout = segs.map((p, i) => {
      const sh = (p.value / total) * barH;
      const center = acc + sh / 2;
      acc += sh;
      return { p, sh, center, opacity: 1 - i * 0.38 };
    });
    const heights = layout.map(({ p }) => 17 + Math.ceil(textWidth(p.label, 12) / labelW) * 15);
    for (let i = 1; i < layout.length; i++) {
      const need = heights[i - 1] / 2 + heights[i] / 2 + 4;
      if (layout[i].center - layout[i - 1].center < need)
        layout[i].center = layout[i - 1].center + need;
    }
    if (layout.length && layout[0].center < heights[0] / 2) {
      const shift = heights[0] / 2 - layout[0].center;
      layout.forEach((it) => (it.center += shift));
    }
    const labelsH = Math.max(
      barH,
      layout.length ? layout[layout.length - 1].center + heights[heights.length - 1] / 2 : 0,
    );
    return (
      <div className="min-w-0 flex-1">
        <div className="flex items-end gap-2.5" style={{ height: Math.max(h, labelsH) }}>
          <motion.div
            key={motionKey(animate)}
            className="flex shrink-0 flex-col-reverse overflow-hidden"
            initial={{ height: animate ? 0 : barH }}
            animate={{ height: barH }}
            transition={{
              duration: animate ? chartTheme.motion.grow : 0,
              delay: animate ? idx * 0.08 : 0,
              ease: chartTheme.motion.ease,
            }}
            style={{ borderRadius: 10, gap: 2, width: barW }}
          >
            {layout.map(({ p, sh, opacity }) => (
              <div
                key={p.label}
                style={{
                  flexBasis: sh,
                  flexGrow: 1,
                  background:
                    tone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(tone),
                  opacity: Math.max(0.3, opacity),
                }}
              />
            ))}
          </motion.div>
          <div className="relative min-w-0 flex-1 self-stretch">
            {layout.map(({ p, center }, i) => (
              <div
                key={p.label}
                className="absolute left-0 w-full leading-[15px]"
                style={{ bottom: center - heights[i] / 2 }}
              >
                <div className="tabular text-ink text-[13px] font-semibold">{format(p.value)}</div>
                <div className="text-ink-3 text-[12px]">{p.label}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="border-line mt-2.5 border-t pt-2">
          <div
            className="tabular text-[17px] leading-tight font-semibold"
            style={{ color: toneText(tone) }}
          >
            {format(total)}
          </div>
          <div className="text-ink-2 text-[13px]">{c.label}</div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${ariaLabel ?? `${left.label} compared with ${right.label}`}. ${summary}.`}
      className="w-full"
    >
      <div aria-hidden="true" className="flex items-end gap-4 sm:gap-8">
        {column(left, totals[0], "positive", 0)}
        {column(right, totals[1], "neutral", 1)}
      </div>
    </div>
  );
}
