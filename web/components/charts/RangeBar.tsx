"use client";

import { useMemo } from "react";
import { motion } from "motion/react";
import { formatMoney, formatPct } from "@/lib/format";
import { toneText, type Tone } from "@/lib/tone";
import { clamp, motionKey, textWidth, useChartMotion, useMeasure } from "./internal";
import { chartTheme } from "./theme";

export interface RangeBarMarker {
  value: number;
  /** Plain label, e.g. "Today" or "Fair value". */
  label: string;
  tone?: Tone;
  /** Show the formatted value after the label. Default true. */
  showValue?: boolean;
}

export interface RangeBarZone {
  from: number;
  to: number;
  /** e.g. "Good price zone". */
  label?: string;
  tone?: Tone;
  /** Show "from to to" after the label. Default true when a label is set. */
  showValues?: boolean;
}

export interface RangeBarProps {
  min: number;
  max: number;
  /** e.g. "52-week low". */
  minLabel?: string;
  /** e.g. "52-week high". */
  maxLabel?: string;
  markers: RangeBarMarker[];
  zones?: RangeBarZone[];
  formatValue?: (v: number) => string;
  /** Show the formatted min and max next to their labels. Default true. */
  showEndValues?: boolean;
  ariaLabel?: string;
  /** Text alternative. A summary is generated when omitted. */
  description?: string;
  className?: string;
}

/** Whole dollars for normal share prices, cents only for very small ones. */
function formatRangeMoney(v: number): string {
  return formatMoney(v, { cents: Math.abs(v) < 20 });
}

const ROW = 20;
const TRACK = 10;

/**
 * One horizontal track from min to max with labeled markers and shaded zones.
 * Covers the 52-week range with the good price zone, price vs. fair value,
 * analyst targets and the RSI meter.
 */
export function RangeBar({
  min,
  max,
  minLabel,
  maxLabel,
  markers,
  zones,
  formatValue = formatRangeMoney,
  showEndValues = true,
  ariaLabel,
  description,
  className,
}: RangeBarProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const animate = useChartMotion();
  const span = max - min || 1;
  const pct = (v: number) => clamp((v - min) / span, 0, 1);

  const markerLayout = useMemo(() => {
    const items = markers
      .map((m) => {
        const text = m.showValue === false ? m.label : `${m.label} ${formatValue(m.value)}`;
        const w = textWidth(text, 13) + 6;
        const cx = pct(m.value) * width;
        return { m, text, w, cx, left: clamp(cx - w / 2, 0, Math.max(0, width - w)), row: 0 };
      })
      .sort((a, b) => a.cx - b.cx);
    const rowEnds: number[] = [];
    for (const it of items) {
      let row = 0;
      while (rowEnds[row] !== undefined && it.left < rowEnds[row] + 8) row++;
      it.row = row;
      rowEnds[row] = it.left + it.w;
    }
    return { items, rows: Math.max(1, rowEnds.length) };
    // pct depends on min and max only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, width, min, max, formatValue]);

  const zoneLayout = useMemo(
    () =>
      (zones ?? []).map((z) => {
        const a = pct(Math.min(z.from, z.to));
        const b = pct(Math.max(z.from, z.to));
        const showValues = z.showValues ?? Boolean(z.label);
        const text = z.label
          ? showValues
            ? `${z.label} ${formatValue(Math.min(z.from, z.to))} to ${formatValue(Math.max(z.from, z.to))}`
            : z.label
          : "";
        const w = textWidth(text, 12) + 4;
        const cx = ((a + b) / 2) * width;
        return { z, a, b, text, left: clamp(cx - w / 2, 0, Math.max(0, width - w)) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zones, width, min, max, formatValue],
  );
  const hasZoneLabels = zoneLayout.some((z) => z.text);

  const summary =
    description ??
    [
      `Range from ${formatValue(min)}${minLabel ? ` (${minLabel})` : ""} to ${formatValue(max)}${maxLabel ? ` (${maxLabel})` : ""}.`,
      ...markers.map((m) => `${m.label}: ${formatValue(m.value)}.`),
      ...(zones ?? [])
        .filter((z) => z.label)
        .map(
          (z) =>
            `${z.label}: ${formatValue(Math.min(z.from, z.to))} to ${formatValue(Math.max(z.from, z.to))}.`,
        ),
    ].join(" ");

  const labelsH = markerLayout.rows * ROW;

  return (
    <div
      ref={ref}
      className={className}
      role="img"
      aria-label={ariaLabel ? `${ariaLabel}. ${summary}` : summary}
      style={{ width: "100%" }}
    >
      {/* Marker labels */}
      <div aria-hidden="true" style={{ position: "relative", height: labelsH + 6 }}>
        {width > 0
          ? markerLayout.items.map(({ m, text, left, cx, row }) => {
              const bottom = 6 + row * ROW;
              return (
                <div key={`${m.label}-${m.value}`}>
                  <span
                    className="tabular absolute text-[13px] leading-none font-semibold whitespace-nowrap"
                    style={{ left, bottom, color: toneText(m.tone ?? "neutral"), padding: "0 3px" }}
                  >
                    {text}
                  </span>
                  <span
                    className="absolute"
                    style={{
                      left: cx - 0.5,
                      bottom: 0,
                      width: 1,
                      height: 4 + row * ROW,
                      background: chartTheme.color.label,
                      opacity: 0.5,
                    }}
                  />
                </div>
              );
            })
          : null}
      </div>

      {/* Track */}
      <div
        aria-hidden="true"
        style={{
          position: "relative",
          height: TRACK,
          borderRadius: 999,
          background: chartTheme.color.track,
        }}
      >
        {zoneLayout.map(({ z, a, b }, i) => (
          <motion.div
            key={motionKey(animate, i)}
            initial={{ opacity: animate ? 0 : 1 }}
            animate={{ opacity: 1 }}
            transition={{ duration: chartTheme.motion.fade }}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${a * 100}%`,
              width: `${Math.max(1.5, (b - a) * 100)}%`,
              borderRadius: 999,
              background: chartTheme.color.tone(z.tone ?? "positive"),
              opacity: 0.55,
            }}
          />
        ))}
        {markers.map((m) => (
          <motion.div
            key={motionKey(animate, `${m.label}-${m.value}`)}
            initial={{ left: animate ? "0%" : `${pct(m.value) * 100}%`, opacity: animate ? 0 : 1 }}
            animate={{ left: `${pct(m.value) * 100}%`, opacity: 1 }}
            transition={{
              duration: animate ? chartTheme.motion.grow : 0,
              ease: chartTheme.motion.ease,
            }}
            style={{
              position: "absolute",
              top: "50%",
              width: 18,
              height: 18,
              marginLeft: -9,
              marginTop: -9,
              borderRadius: 999,
              background: chartTheme.color.tone(m.tone ?? "neutral"),
              border: `3px solid ${chartTheme.color.halo}`,
              boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
            }}
          />
        ))}
      </div>

      {/* Zone labels */}
      {hasZoneLabels ? (
        <div aria-hidden="true" style={{ position: "relative", height: ROW, marginTop: 5 }}>
          {width > 0
            ? zoneLayout.map(({ z, text, left }, i) =>
                text ? (
                  <span
                    key={i}
                    className="tabular absolute top-0.5 text-[12px] leading-none font-medium whitespace-nowrap"
                    style={{ left, color: toneText(z.tone ?? "positive"), padding: "0 2px" }}
                  >
                    {text}
                  </span>
                ) : null,
              )
            : null}
        </div>
      ) : null}

      {/* End labels */}
      {minLabel || maxLabel || showEndValues ? (
        <div
          aria-hidden="true"
          className="text-ink-3 tabular flex justify-between gap-3 text-[12px] leading-tight"
          style={{ marginTop: hasZoneLabels ? 2 : 8 }}
        >
          <span>
            {showEndValues ? (
              <span className="text-ink-2 font-medium">{formatValue(min)}</span>
            ) : null}
            {showEndValues && minLabel ? " " : null}
            {minLabel}
          </span>
          <span className="text-right">
            {maxLabel}
            {showEndValues && maxLabel ? " " : null}
            {showEndValues ? (
              <span className="text-ink-2 font-medium">{formatValue(max)}</span>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export interface RsiMeterProps {
  /** RSI from 0 to 100. */
  value: number;
  /** Label at the low end. Default "Oversold". */
  lowLabel?: string;
  /** Label at the high end. Default "Overbought". */
  highLabel?: string;
  /** Label on the marker. Default "Now". */
  markerLabel?: string;
  ariaLabel?: string;
}

/** RSI as a track from "Oversold" to "Overbought" with one marker, instead of a raw line. */
export function RsiMeter({
  value,
  lowLabel = "Oversold",
  highLabel = "Overbought",
  markerLabel = "Now",
  ariaLabel = "Recent buying pressure",
}: RsiMeterProps) {
  const tone: Tone = value >= 70 ? "caution" : value <= 30 ? "accent" : "neutral";
  const state = value >= 70 ? "running hot" : value <= 30 ? "beaten down" : "in the normal range";
  return (
    <RangeBar
      min={0}
      max={100}
      minLabel={lowLabel}
      maxLabel={highLabel}
      showEndValues={false}
      formatValue={(v) => v.toFixed(0)}
      zones={[
        { from: 0, to: 30, tone: "neutral" },
        { from: 70, to: 100, tone: "neutral" },
      ]}
      markers={[{ value, label: markerLabel, tone }]}
      ariaLabel={ariaLabel}
      description={`${markerLabel}: ${value.toFixed(0)} out of 100, ${state}. Below 30 is ${lowLabel.toLowerCase()}, above 70 is ${highLabel.toLowerCase()}.`}
    />
  );
}

export interface SplitBarPart {
  /** e.g. "Higher than today". */
  label: string;
  /** Share as a fraction, e.g. 0.54. */
  value: number;
  tone?: Tone;
}

export interface SplitBarProps {
  left: SplitBarPart;
  right: SplitBarPart;
  format?: (v: number) => string;
  ariaLabel?: string;
}

/** A single bar split in two, e.g. "Higher than today 54%" and "Lower than today 46%". */
export function SplitBar({
  left,
  right,
  format = (v) => formatPct(v, { digits: 0 }),
  ariaLabel,
}: SplitBarProps) {
  const animate = useChartMotion();
  const total = left.value + right.value || 1;
  const share = clamp(left.value / total, 0.04, 0.96);
  const lTone = left.tone ?? "positive";
  const rTone = right.tone ?? "neutral";
  const text = `${left.label}: ${format(left.value)}. ${right.label}: ${format(right.value)}.`;
  return (
    <div role="img" aria-label={ariaLabel ? `${ariaLabel}. ${text}` : text} className="w-full">
      <div aria-hidden="true" className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div
            className="tabular text-[22px] leading-none font-semibold"
            style={{ color: toneText(lTone) }}
          >
            {format(left.value)}
          </div>
          <div className="text-ink-2 mt-1 text-[13px] leading-tight">{left.label}</div>
        </div>
        <div className="min-w-0 text-right">
          <div
            className="tabular text-[22px] leading-none font-semibold"
            style={{ color: toneText(rTone) }}
          >
            {format(right.value)}
          </div>
          <div className="text-ink-2 mt-1 text-[13px] leading-tight">{right.label}</div>
        </div>
      </div>
      <div aria-hidden="true" className="mt-2.5 flex h-3 gap-[3px]">
        <motion.div
          key={motionKey(animate)}
          initial={{ width: animate ? "50%" : `${share * 100}%` }}
          animate={{ width: `${share * 100}%` }}
          transition={{
            duration: animate ? chartTheme.motion.grow : 0,
            ease: chartTheme.motion.ease,
          }}
          style={{ borderRadius: 999, background: chartTheme.color.tone(lTone) }}
        />
        <div
          style={{
            flex: 1,
            borderRadius: 999,
            background:
              rTone === "neutral" ? chartTheme.color.compare : chartTheme.color.tone(rTone),
            opacity: rTone === "neutral" ? 0.6 : 1,
          }}
        />
      </div>
    </div>
  );
}
