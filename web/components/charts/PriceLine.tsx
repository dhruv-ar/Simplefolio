"use client";

import { useId, useMemo } from "react";
import { motion } from "motion/react";
import { curveMonotoneX } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { area as areaPath, line as linePath } from "@visx/shape";
import {
  dateToMs,
  formatDate,
  formatDateShort,
  formatMoney,
  formatMonthYear,
  formatPct,
} from "@/lib/format";
import { toneForChange, toneText, type Tone } from "@/lib/tone";
import {
  ChartSvg,
  clamp,
  extent,
  labelStyle,
  textWidth,
  useChartHeight,
  useChartMotion,
  useScrub,
  type SeriesPoint,
} from "./internal";
import { chartTheme } from "./theme";

export type MarkerKind = "earnings" | "news" | "high" | "low" | "today" | "cross" | "event";

export interface PriceLineMarker {
  /** Date of the point, "YYYY-MM-DD". Snaps to the nearest data point. */
  t: string;
  /** Plain on-chart label, e.g. "All-time high" or "Earnings day". */
  label: string;
  kind?: MarkerKind;
  tone?: Tone;
}

export interface PriceLineOverlay {
  data: SeriesPoint[];
  /** End-of-line label, e.g. "50-day average". */
  label: string;
  /** A tone color, "ink" for the neutral text color, or gray when omitted. */
  tone?: Tone | "ink";
  dashed?: boolean;
}

export interface ScrubPoint {
  index: number;
  t: string;
  v: number;
  /** Value of the comparison series on the same date, when there is one. */
  comparison?: number;
}

export interface PriceLineProps {
  data: SeriesPoint[];
  /** "auto" is green when the range ends higher than it started, red when lower. Default "auto". */
  tone?: Tone | "auto";
  /** Chart height in px. Default 232. Grows in the full-screen view. */
  height?: number;
  /** Fill under the line with a gradient that fades to transparent. */
  area?: boolean;
  /** Where the area fill ends: the bottom of the chart, or a value (0 for an "underwater" drawdown chart). */
  areaBase?: "bottom" | number;
  /** Faint dotted line at the starting value ("start"), at a fixed value, or none. Default "start". */
  baseline?: "start" | number | false;
  /** Gray comparison line, e.g. the S&P 500. */
  comparison?: { data: SeriesPoint[]; label: string };
  /** Soft extra lines such as moving averages, labeled at their right end. */
  overlays?: PriceLineOverlay[];
  /** Horizontal shaded band, e.g. the good price zone or the usual range. */
  band?: { from: number; to: number; label?: string; tone?: Tone };
  /** Dashed horizontal line with a label, e.g. "Fair value $142". */
  referenceLine?: { value: number; label: string; tone?: Tone };
  /** Labeled points on the line. */
  markers?: PriceLineMarker[];
  /** Name of the main series, used in the readout, end label and text alternative. */
  label?: string;
  formatValue?: (v: number) => string;
  formatDate?: (t: string) => string;
  /** Hover or touch-drag to explore. Default true. */
  scrub?: boolean;
  onScrub?: (point: ScrubPoint | null) => void;
  /** Built-in live value and date above the chart. Default true. */
  showReadout?: boolean;
  /** Text shown next to the value when not scrubbing. Defaults to the last date. */
  restLabel?: string;
  /** Show the change from the first point in the readout. Default true when tone is "auto". */
  showChange?: boolean;
  /** Force the y range. By default it fits everything drawn. */
  yDomain?: [number, number];
  ariaLabel?: string;
  /** Text alternative. A summary is generated when omitted. */
  description?: string;
}

const M = { top: 22, bottom: 24, left: 2, right: 6 };

interface Spot {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

/** Picks the candidate label position that covers the fewest plotted points. */
function clearestSpot(cands: Spot[], w: number, pts: Array<[number, number]>): Spot {
  let best = cands[0];
  let bestHits = Infinity;
  for (const c of cands) {
    const x0 = (c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2) - 4;
    const x1 = x0 + w + 8;
    const y0 = c.y - 14;
    const y1 = c.y + 5;
    let hits = 0;
    for (const [px, py] of pts) if (px >= x0 && px <= x1 && py >= y0 && py <= y1) hits++;
    if (hits < bestHits) {
      bestHits = hits;
      best = c;
    }
  }
  return best;
}

export function PriceLine({
  data,
  tone = "auto",
  height = chartTheme.height.md,
  area = false,
  areaBase = "bottom",
  baseline = "start",
  comparison,
  overlays,
  band,
  referenceLine,
  markers,
  label,
  formatValue = formatMoney,
  formatDate: fmtDate = formatDate,
  scrub = true,
  onScrub,
  showReadout = true,
  restLabel,
  showChange,
  yDomain,
  ariaLabel,
  description,
}: PriceLineProps) {
  const h = useChartHeight(height);
  const animate = useChartMotion();
  const uid = useId().replace(/:/g, "");

  const first = data[0];
  const last = data[data.length - 1];
  const resolvedTone: Tone =
    tone === "auto" ? (first && last ? toneForChange(last.v - first.v) : "neutral") : tone;
  const color = chartTheme.color.tone(resolvedTone);
  const withChange = showChange ?? tone === "auto";

  const times = useMemo(() => data.map((p) => dateToMs(p.t)), [data]);
  const compByT = useMemo(() => {
    const m = new Map<string, number>();
    comparison?.data.forEach((p) => m.set(p.t, p.v));
    return m;
  }, [comparison]);

  const [yMin, yMax] = useMemo(() => {
    if (yDomain) return yDomain;
    const vals = data.map((p) => p.v);
    comparison?.data.forEach((p) => vals.push(p.v));
    overlays?.forEach((o) => o.data.forEach((p) => vals.push(p.v)));
    if (band) vals.push(band.from, band.to);
    if (referenceLine) vals.push(referenceLine.value);
    if (typeof baseline === "number") vals.push(baseline);
    if (typeof areaBase === "number") vals.push(areaBase);
    const [lo, hi] = extent(vals);
    const pad = (hi - lo) * 0.07;
    return [typeof areaBase === "number" && lo === areaBase ? lo : lo - pad, hi + pad];
  }, [data, comparison, overlays, band, referenceLine, baseline, areaBase, yDomain]);

  const summary =
    description ??
    (first && last
      ? `${label ?? "The line"} starts at ${formatValue(first.v)} on ${fmtDate(first.t)} and ends at ${formatValue(last.v)} on ${fmtDate(last.t)}. Lowest ${formatValue(Math.min(...data.map((p) => p.v)))}, highest ${formatValue(Math.max(...data.map((p) => p.v)))}.` +
        (comparison && comparison.data.length
          ? ` ${comparison.label} ends at ${formatValue(comparison.data[comparison.data.length - 1].v)}.`
          : "") +
        (markers?.length
          ? ` Marked: ${markers.map((m) => `${m.label} (${fmtDate(m.t)})`).join(", ")}.`
          : "")
      : "No data yet.");

  if (!first || !last || data.length < 2) {
    return (
      <div
        className="text-ink-3 text-small flex items-center justify-center"
        style={{ height: h }}
        role="img"
        aria-label={ariaLabel ?? "Chart"}
      >
        We do not have enough data for this yet.
      </div>
    );
  }

  return (
    <PriceLineInner
      {...{
        data,
        times,
        compByT,
        comparison,
        overlays,
        band,
        referenceLine,
        markers,
        label,
        formatValue,
        fmtDate,
        scrub,
        onScrub,
        showReadout,
        restLabel,
        withChange,
        area,
        areaBase,
        baseline,
        color,
        resolvedTone,
        yMin,
        yMax,
        h,
        animate,
        uid,
        summary,
        ariaLabel: ariaLabel ?? `${label ?? "Price"} chart`,
      }}
    />
  );
}

interface InnerProps {
  data: SeriesPoint[];
  times: number[];
  compByT: Map<string, number>;
  comparison?: { data: SeriesPoint[]; label: string };
  overlays?: PriceLineOverlay[];
  band?: { from: number; to: number; label?: string; tone?: Tone };
  referenceLine?: { value: number; label: string; tone?: Tone };
  markers?: PriceLineMarker[];
  label?: string;
  formatValue: (v: number) => string;
  fmtDate: (t: string) => string;
  scrub: boolean;
  onScrub?: (point: ScrubPoint | null) => void;
  showReadout: boolean;
  restLabel?: string;
  withChange: boolean;
  area: boolean;
  areaBase: "bottom" | number;
  baseline: "start" | number | false;
  color: string;
  resolvedTone: Tone;
  yMin: number;
  yMax: number;
  h: number;
  animate: boolean;
  uid: string;
  summary: string;
  ariaLabel: string;
}

function PriceLineInner(p: InnerProps) {
  const { data, times, h } = p;
  const first = data[0];
  const last = data[data.length - 1];

  return (
    <div className="w-full">
      <ChartSvg height={h} ariaLabel={p.ariaLabel} description={p.summary}>
        {(width) => <Plot {...p} width={width} first={first} last={last} times={times} />}
      </ChartSvg>
    </div>
  );
}

function Plot(p: InnerProps & { width: number; first: SeriesPoint; last: SeriesPoint }) {
  const {
    data,
    times,
    width,
    h,
    yMin,
    yMax,
    color,
    uid,
    animate,
    first,
    last,
    formatValue,
    fmtDate,
    comparison,
    overlays,
    band,
    referenceLine,
    markers,
    label,
    baseline,
    area,
    areaBase,
  } = p;

  const readoutH = p.showReadout ? 46 : 0;
  const top = M.top + readoutH;
  const innerW = Math.max(10, width - M.left - M.right);
  const innerH = Math.max(10, h - top - M.bottom);

  const x = useMemo(
    () =>
      scaleLinear<number>({
        domain: [times[0], times[times.length - 1]],
        range: [M.left, M.left + innerW],
      }),
    [times, innerW],
  );
  const y = useMemo(
    () => scaleLinear<number>({ domain: [yMin, yMax], range: [top + innerH, top] }),
    [yMin, yMax, top, innerH],
  );
  const xs = useMemo(() => times.map((t) => x(t)), [times, x]);

  const gen = useMemo(
    () =>
      linePath<SeriesPoint>({
        x: (d) => x(dateToMs(d.t)),
        y: (d) => y(d.v),
        curve: curveMonotoneX,
      }),
    [x, y],
  );
  const mainD = useMemo(() => gen(data) ?? "", [gen, data]);
  const baseY = typeof areaBase === "number" ? y(areaBase) : top + innerH;
  const areaD = useMemo(
    () =>
      area
        ? (areaPath<SeriesPoint>({
            x: (d) => x(dateToMs(d.t)),
            y0: baseY,
            y1: (d) => y(d.v),
            curve: curveMonotoneX,
          })(data) ?? "")
        : "",
    [area, data, x, y, baseY],
  );
  // An "underwater" area hangs down from its base, so the gradient flips.
  const hangs = typeof areaBase === "number" && baseY <= y(last.v);

  const { index, handlers } = useScrub(xs, p.scrub, (i) => {
    if (!p.onScrub) return;
    if (i === null) p.onScrub(null);
    else p.onScrub({ index: i, t: data[i].t, v: data[i].v, comparison: p.compByT.get(data[i].t) });
  });
  const active = index !== null ? data[index] : last;
  const activeComp = comparison
    ? (p.compByT.get(active.t) ?? comparison.data[comparison.data.length - 1]?.v)
    : undefined;
  const change = first.v !== 0 ? (active.v - first.v) / Math.abs(first.v) : 0;

  // End-of-line labels, nudged apart so they never overlap.
  const endLabels = useMemo(() => {
    const items: Array<{ text: string; y: number; fill: string }> = [];
    const showMain = Boolean(label && (comparison || overlays?.length));
    if (showMain) items.push({ text: label!, y: y(last.v), fill: toneText(p.resolvedTone) });
    if (comparison?.data.length) {
      items.push({
        text: comparison.label,
        y: y(comparison.data[comparison.data.length - 1].v),
        fill: chartTheme.color.label,
      });
    }
    overlays?.forEach((o) => {
      if (!o.data.length) return;
      items.push({
        text: o.label,
        y: y(o.data[o.data.length - 1].v),
        fill:
          o.tone === "ink"
            ? chartTheme.color.ink
            : o.tone
              ? toneText(o.tone)
              : chartTheme.color.label,
      });
    });
    items.sort((a, b) => a.y - b.y);
    const gap = 15;
    // Labels sit just above their line; the lowest line carries its label underneath
    // so two lines that end close together do not share the same strip.
    const placed = items.map((it, i) => ({
      ...it,
      ly: items.length > 1 && i === items.length - 1 ? it.y + 15 : it.y - 7,
    }));
    for (let i = 1; i < placed.length; i++) {
      if (placed[i].ly - placed[i - 1].ly < gap) placed[i].ly = placed[i - 1].ly + gap;
    }
    const overflow = placed.length ? placed[placed.length - 1].ly - (top + innerH - 2) : 0;
    if (overflow > 0) placed.forEach((it) => (it.ly -= overflow));
    for (let i = placed.length - 2; i >= 0; i--) {
      if (placed[i + 1].ly - placed[i].ly < gap) placed[i].ly = placed[i + 1].ly - gap;
    }
    return placed.map((it) => ({ ...it, ly: Math.max(top + 4, it.ly) }));
  }, [label, comparison, overlays, y, last.v, p.resolvedTone, top, innerH]);

  // Every plotted point, used to keep band and reference labels off the lines.
  const allPts = useMemo(() => {
    const pts: Array<[number, number]> = data.map((d, i) => [xs[i], y(d.v)]);
    comparison?.data.forEach((d) => pts.push([x(dateToMs(d.t)), y(d.v)]));
    overlays?.forEach((o) => o.data.forEach((d) => pts.push([x(dateToMs(d.t)), y(d.v)])));
    return pts;
  }, [data, xs, x, y, comparison, overlays]);
  const hasEndLabels = endLabels.length > 0;
  const midX = M.left + innerW / 2;

  // Marker dots and labels. Each label tries a few positions around its point and takes
  // the one that covers the least of the lines; if every position collides with another
  // label, the dot stays and the label is dropped (it is still in the text alternative).
  const placedMarkers = useMemo(() => {
    if (!markers?.length) return [];
    type Box = { x0: number; x1: number; y0: number; y1: number };
    const boxes: Box[] = endLabels.map((it) => {
      const w = textWidth(it.text, chartTheme.font.tick);
      return {
        x0: M.left + innerW - 2 - w - 2,
        x1: M.left + innerW,
        y0: it.ly - 12,
        y1: it.ly + 4,
      };
    });
    const hit = (b: Box) =>
      boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const hitsOf = (b: Box) => {
      let n = 0;
      for (const [px, py] of allPts) if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) n++;
      return n;
    };
    return markers.map((m) => {
      const ms = dateToMs(m.t);
      let i = 0;
      let best = Infinity;
      for (let k = 0; k < times.length; k++) {
        const d = Math.abs(times[k] - ms);
        if (d < best) {
          best = d;
          i = k;
        }
      }
      const px = xs[i];
      const py = y(data[i].v);
      const w = textWidth(m.label, chartTheme.font.tick);
      const lo = M.left;
      const hi = M.left + innerW;
      const cands: Array<{ tx: number; y: number; anchor: "start" | "middle" | "end"; box: Box }> =
        [];
      const add = (anchor: "start" | "middle" | "end", below: boolean) => {
        const tx = anchor === "start" ? px + 7 : anchor === "end" ? px - 7 : px;
        const x0 = anchor === "start" ? tx : anchor === "end" ? tx - w : tx - w / 2;
        if (x0 < lo - 1 || x0 + w > hi + 1) return;
        const ty = below ? py + 19 : py - 11;
        const box = { x0: x0 - 2, x1: x0 + w + 2, y0: ty - 11, y1: ty + 4 };
        if (!below && box.y0 < top - 18) return;
        // A label may dip into the date row as long as it stays clear of the two corner dates.
        const clearOfDates = box.x0 > lo + 64 && box.x1 < hi - 64;
        if (below && box.y1 > top + innerH + (clearOfDates ? 24 : 2)) return;
        cands.push({ tx, y: ty, anchor, box });
      };
      const order = m.kind === "low" ? [true, false] : [false, true];
      for (const below of order) {
        add("middle", below);
        add("start", below);
        add("end", below);
      }
      let chosen: (typeof cands)[number] | null = null;
      let fewest = Infinity;
      for (const c of cands) {
        if (hit(c.box)) continue;
        const n = hitsOf(c.box);
        if (n < fewest) {
          fewest = n;
          chosen = c;
        }
      }
      if (chosen) boxes.push(chosen.box);
      const toned =
        m.tone ??
        (m.kind === "high" || m.kind === "low" || m.kind === "today" ? p.resolvedTone : undefined);
      return {
        m,
        px,
        py,
        tx: chosen?.tx ?? px,
        anchor: chosen?.anchor ?? "middle",
        labelY: chosen?.y ?? null,
        toned,
      };
    });
  }, [markers, times, xs, y, data, innerW, top, innerH, p.resolvedTone, endLabels, allPts]);

  const bandSpot = useMemo(() => {
    if (!band?.label) return null;
    const w = textWidth(band.label, chartTheme.font.tick);
    const bTop = y(Math.max(band.from, band.to));
    const bBot = y(Math.min(band.from, band.to));
    const left = M.left + 6;
    const right = M.left + innerW - 6;
    const cands: Spot[] =
      bBot - bTop >= 20
        ? [
            { x: left, y: bTop + 14, anchor: "start" },
            { x: left, y: bBot - 6, anchor: "start" },
            { x: midX, y: bTop + 14, anchor: "middle" },
            { x: midX, y: bBot - 6, anchor: "middle" },
          ]
        : [
            { x: left, y: bTop - 5, anchor: "start" },
            { x: left, y: bBot + 13, anchor: "start" },
            { x: midX, y: bTop - 5, anchor: "middle" },
            { x: midX, y: bBot + 13, anchor: "middle" },
          ];
    if (!hasEndLabels)
      cands.push({ x: right, y: bBot - bTop >= 20 ? bTop + 14 : bTop - 5, anchor: "end" });
    return clearestSpot(cands, w, allPts);
  }, [band, y, innerW, midX, hasEndLabels, allPts]);

  const refSpot = useMemo(() => {
    if (!referenceLine) return null;
    const w = textWidth(referenceLine.label, chartTheme.font.tick);
    const ry = y(referenceLine.value);
    const left = M.left + 6;
    const cands: Spot[] = [
      { x: left, y: ry - 6, anchor: "start" },
      { x: left, y: ry + 14, anchor: "start" },
      { x: midX, y: ry - 6, anchor: "middle" },
      { x: midX, y: ry + 14, anchor: "middle" },
    ];
    if (!hasEndLabels) {
      cands.push({ x: M.left + innerW - 6, y: ry - 6, anchor: "end" });
      cands.push({ x: M.left + innerW - 6, y: ry + 14, anchor: "end" });
    }
    return clearestSpot(cands, w, allPts);
  }, [referenceLine, y, innerW, midX, hasEndLabels, allPts]);

  const spanDays = (times[times.length - 1] - times[0]) / 86_400_000;
  const axisFmt = spanDays > 300 ? formatMonthYear : formatDateShort;
  const baselineV = baseline === "start" ? first.v : baseline === false ? null : baseline;
  const drawKey = `${data.length}:${first.t}:${last.t}`;
  const scrubX = index !== null ? xs[index] : null;

  return (
    <g>
      <defs>
        <linearGradient
          id={`area-${uid}`}
          x1="0"
          x2="0"
          y1={top}
          y2={top + innerH}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor={color} stopOpacity={hangs ? 0.04 : chartTheme.opacity.area} />
          <stop
            offset="1"
            stopColor={color}
            stopOpacity={hangs ? chartTheme.opacity.area + 0.06 : 0}
          />
        </linearGradient>
        <clipPath id={`reveal-${uid}`}>
          <motion.rect
            key={drawKey}
            x={0}
            y={0}
            height={h}
            initial={{ width: animate ? 0 : width }}
            animate={{ width }}
            transition={{
              duration: animate ? chartTheme.motion.draw : 0,
              ease: chartTheme.motion.ease,
            }}
          />
        </clipPath>
      </defs>

      {/* Live readout: the headline number follows the finger. */}
      {p.showReadout ? (
        <g aria-hidden="true">
          <text
            x={M.left}
            y={24}
            style={{
              fontSize: 24,
              fontWeight: 650,
              letterSpacing: "-0.02em",
              fontVariantNumeric: "tabular-nums",
            }}
            fill={chartTheme.color.ink}
          >
            {formatValue(active.v)}
          </text>
          <text
            x={M.left}
            y={43}
            style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}
            fill={chartTheme.color.label}
          >
            {p.withChange ? (
              <tspan fill={toneText(toneForChange(change))} fontWeight={600}>
                {formatPct(change, { sign: true, digits: 1 })}
                {"  "}
              </tspan>
            ) : null}
            <tspan>{index === null ? (p.restLabel ?? fmtDate(active.t)) : fmtDate(active.t)}</tspan>
            {comparison && activeComp !== undefined ? (
              <tspan>
                {"  ·  "}
                {comparison.label} {formatValue(activeComp)}
              </tspan>
            ) : null}
          </text>
        </g>
      ) : null}

      {/* Shaded band (good price zone, usual range) */}
      {band ? (
        <g>
          <rect
            x={M.left}
            width={innerW}
            y={y(Math.max(band.from, band.to))}
            height={Math.max(2, Math.abs(y(band.from) - y(band.to)))}
            rx={4}
            fill={chartTheme.color.tone(band.tone ?? "positive")}
            opacity={chartTheme.opacity.band}
          />
          {band.label && bandSpot ? (
            <text
              x={bandSpot.x}
              y={bandSpot.y}
              textAnchor={bandSpot.anchor}
              fill={toneText(band.tone ?? "positive")}
              style={labelStyle(chartTheme.font.tick)}
            >
              {band.label}
            </text>
          ) : null}
        </g>
      ) : null}

      {/* Faint dotted line at the starting value */}
      {baselineV !== null && baselineV >= yMin && baselineV <= yMax ? (
        <line
          x1={M.left}
          x2={M.left + innerW}
          y1={y(baselineV)}
          y2={y(baselineV)}
          stroke={chartTheme.color.label}
          strokeOpacity={0.55}
          strokeWidth={chartTheme.stroke.hair}
          strokeDasharray={chartTheme.stroke.dot}
          strokeLinecap="round"
        />
      ) : null}

      {referenceLine ? (
        <g>
          <line
            x1={M.left}
            x2={M.left + innerW}
            y1={y(referenceLine.value)}
            y2={y(referenceLine.value)}
            stroke={chartTheme.color.tone(referenceLine.tone ?? "accent")}
            strokeWidth={chartTheme.stroke.soft}
            strokeDasharray={chartTheme.stroke.dash}
          />
          <text
            x={refSpot?.x ?? M.left + 6}
            y={refSpot?.y ?? y(referenceLine.value) - 6}
            textAnchor={refSpot?.anchor ?? "start"}
            fill={toneText(referenceLine.tone ?? "accent")}
            style={labelStyle(chartTheme.font.tick)}
          >
            {referenceLine.label}
          </text>
        </g>
      ) : null}

      <g clipPath={`url(#reveal-${uid})`}>
        {area ? <path d={areaD} fill={`url(#area-${uid})`} /> : null}
        {comparison?.data.length ? (
          <path
            d={gen(comparison.data) ?? ""}
            fill="none"
            stroke={chartTheme.color.compare}
            strokeWidth={chartTheme.stroke.soft}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {overlays?.map((o) => (
          <path
            key={o.label}
            d={gen(o.data) ?? ""}
            fill="none"
            stroke={
              o.tone === "ink"
                ? chartTheme.color.ink
                : o.tone
                  ? chartTheme.color.tone(o.tone)
                  : chartTheme.color.compare
            }
            strokeOpacity={o.tone && o.tone !== "ink" ? 0.75 : 1}
            strokeWidth={chartTheme.stroke.soft}
            strokeDasharray={o.dashed ? chartTheme.stroke.dash : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        <path
          d={mainD}
          fill="none"
          stroke={color}
          strokeWidth={chartTheme.stroke.line}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {index === null ? (
          <circle
            cx={xs[xs.length - 1]}
            cy={clamp(y(last.v), top, top + innerH)}
            r={3.5}
            fill={color}
            stroke={chartTheme.color.halo}
            strokeWidth={2}
          />
        ) : null}
      </g>

      <motion.g
        key={`ann-${drawKey}`}
        initial={{ opacity: animate ? 0 : 1 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: chartTheme.motion.fade,
          delay: animate ? chartTheme.motion.draw * 0.75 : 0,
        }}
      >
        {endLabels.map((it) => (
          <text
            key={it.text}
            x={M.left + innerW - 2}
            y={it.ly}
            textAnchor="end"
            fill={it.fill}
            style={labelStyle(chartTheme.font.tick)}
          >
            {it.text}
          </text>
        ))}
        {placedMarkers.map(({ m, px, py, tx, anchor, labelY, toned }) => (
          <g key={`${m.t}-${m.label}`}>
            <circle
              cx={px}
              cy={py}
              r={4}
              fill={toned ? chartTheme.color.tone(toned) : chartTheme.color.surface}
              stroke={toned ? chartTheme.color.halo : chartTheme.color.ink}
              strokeWidth={toned ? 2 : 1.75}
            />
            {labelY !== null ? (
              <text
                x={tx}
                y={labelY}
                textAnchor={anchor}
                fill={toned ? toneText(toned) : chartTheme.color.ink}
                style={labelStyle(chartTheme.font.tick)}
              >
                {m.label}
              </text>
            ) : null}
          </g>
        ))}
      </motion.g>

      {/* Date labels */}
      <g
        aria-hidden="true"
        fill={chartTheme.color.label}
        style={{ fontSize: chartTheme.font.tick, fontVariantNumeric: "tabular-nums" }}
      >
        <text x={M.left} y={h - 5}>
          {axisFmt(first.t)}
        </text>
        <text x={M.left + innerW} y={h - 5} textAnchor="end">
          {axisFmt(last.t)}
        </text>
      </g>

      {/* Scrub line */}
      {scrubX !== null && index !== null ? (
        <g pointerEvents="none">
          <line
            x1={scrubX}
            x2={scrubX}
            y1={top - 8}
            y2={top + innerH}
            stroke={chartTheme.color.ink}
            strokeOpacity={0.28}
            strokeWidth={chartTheme.stroke.hair}
          />
          {comparison && p.compByT.has(data[index].t) ? (
            <circle
              cx={scrubX}
              cy={y(p.compByT.get(data[index].t)!)}
              r={3.5}
              fill={chartTheme.color.compare}
              stroke={chartTheme.color.halo}
              strokeWidth={2}
            />
          ) : null}
          <circle
            cx={scrubX}
            cy={y(data[index].v)}
            r={5}
            fill={color}
            stroke={chartTheme.color.halo}
            strokeWidth={2.5}
          />
        </g>
      ) : null}

      {p.scrub ? (
        <rect
          x={0}
          y={top - 8}
          width={width}
          height={innerH + 8 + M.bottom}
          fill="transparent"
          style={{ touchAction: "pan-y", cursor: "crosshair" }}
          {...handlers}
        />
      ) : null}
    </g>
  );
}
