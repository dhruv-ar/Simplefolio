"use client";

import { useId, useMemo } from "react";
import { motion } from "motion/react";
import { curveMonotoneX } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { area as areaPath, line as linePath } from "@visx/shape";
import { dateToMs, formatDate, formatDateShort, formatMoney, formatMonthYear } from "@/lib/format";
import { toneText, type Tone } from "@/lib/tone";
import {
  ChartSvg,
  extent,
  labelStyle,
  useChartHeight,
  useChartMotion,
  useScrub,
  type SeriesPoint,
} from "./internal";
import { chartTheme } from "./theme";

export interface ForecastPoint {
  /** "YYYY-MM-DD" */
  t: string;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface ForecastScrubPoint {
  t: string;
  /** Past price, when the finger is on the history. */
  v?: number;
  /** Simulated range, when the finger is on the future. */
  range?: ForecastPoint;
}

export interface ForecastConeProps {
  /** Past prices, oldest first. The last point is "today". */
  history: SeriesPoint[];
  /** Simulated percentiles for future dates, oldest first. */
  forecast: ForecastPoint[];
  /** About 20 sample simulations. Each array lines up with `forecast` dates. */
  samplePaths?: number[][];
  /** Color of the cone. Default "accent" (blue). */
  tone?: Tone;
  /** Default 280. Grows in the full-screen view. */
  height?: number;
  formatValue?: (v: number) => string;
  formatDate?: (t: string) => string;
  /** Words for the three labeled endpoints. */
  endLabels?: { low?: string; mid?: string; high?: string };
  todayLabel?: string;
  scrub?: boolean;
  onScrub?: (point: ForecastScrubPoint | null) => void;
  showReadout?: boolean;
  ariaLabel?: string;
  description?: string;
}

const M = { top: 22, bottom: 24, left: 2, right: 74 };

export function ForecastCone({
  history,
  forecast,
  samplePaths,
  tone = "accent",
  height = 280,
  formatValue = formatMoney,
  formatDate: fmtDate = formatDate,
  endLabels,
  todayLabel = "Today",
  scrub = true,
  onScrub,
  showReadout = true,
  ariaLabel,
  description,
}: ForecastConeProps) {
  const h = useChartHeight(height);
  const today = history[history.length - 1];
  const end = forecast[forecast.length - 1];

  // The cone always starts from today's price so the line flows into it.
  const cone = useMemo<ForecastPoint[]>(() => {
    if (!today || !forecast.length) return [];
    if (forecast[0].t <= today.t) return forecast;
    return [
      { t: today.t, p10: today.v, p25: today.v, p50: today.v, p75: today.v, p90: today.v },
      ...forecast,
    ];
  }, [forecast, today]);

  if (!today || !end || history.length < 2) {
    return (
      <div
        className="text-ink-3 text-small flex items-center justify-center"
        style={{ height: h }}
        role="img"
        aria-label={ariaLabel ?? "Forecast chart"}
      >
        We do not have enough data for this yet.
      </div>
    );
  }

  const summary =
    description ??
    `Past price from ${fmtDate(history[0].t)} to ${fmtDate(today.t)}, ending at ${formatValue(today.v)}. ` +
      `Simulated range by ${fmtDate(end.t)}: low case ${formatValue(end.p10)}, middle case ${formatValue(end.p50)}, high case ${formatValue(end.p90)}. ` +
      `Half of the simulations end between ${formatValue(end.p25)} and ${formatValue(end.p75)}. This is a range of possibilities, not a prediction.`;

  return (
    <ChartSvg
      height={h}
      ariaLabel={ariaLabel ?? "Past price and simulated range ahead"}
      description={summary}
    >
      {(width) => (
        <ConePlot
          width={width}
          h={h}
          history={history}
          cone={cone}
          samplePaths={samplePaths}
          offset={cone.length - forecast.length}
          tone={tone}
          formatValue={formatValue}
          fmtDate={fmtDate}
          endLabels={endLabels}
          todayLabel={todayLabel}
          scrub={scrub}
          onScrub={onScrub}
          showReadout={showReadout}
        />
      )}
    </ChartSvg>
  );
}

interface ConePlotProps {
  width: number;
  h: number;
  history: SeriesPoint[];
  cone: ForecastPoint[];
  samplePaths?: number[][];
  /** 1 when a "today" point was prepended to the cone. */
  offset: number;
  tone: Tone;
  formatValue: (v: number) => string;
  fmtDate: (t: string) => string;
  endLabels?: { low?: string; mid?: string; high?: string };
  todayLabel: string;
  scrub: boolean;
  onScrub?: (point: ForecastScrubPoint | null) => void;
  showReadout: boolean;
}

function ConePlot({
  width,
  h,
  history,
  cone,
  samplePaths,
  offset,
  tone,
  formatValue,
  fmtDate,
  endLabels,
  todayLabel,
  scrub,
  onScrub,
  showReadout,
}: ConePlotProps) {
  const uid = useId().replace(/:/g, "");
  const animate = useChartMotion();
  const color = chartTheme.color.tone(tone);
  const today = history[history.length - 1];
  const end = cone[cone.length - 1];

  const readoutH = showReadout ? 46 : 0;
  const top = M.top + readoutH;
  const right = width < 420 ? 66 : M.right;
  const innerW = Math.max(10, width - M.left - right);
  const innerH = Math.max(10, h - top - M.bottom);

  const histT = useMemo(() => history.map((p) => dateToMs(p.t)), [history]);
  const coneT = useMemo(() => cone.map((p) => dateToMs(p.t)), [cone]);

  const x = useMemo(
    () =>
      scaleLinear<number>({
        domain: [histT[0], coneT[coneT.length - 1]],
        range: [M.left, M.left + innerW],
      }),
    [histT, coneT, innerW],
  );
  const y = useMemo(() => {
    const vals = history.map((p) => p.v);
    cone.forEach((p) => vals.push(p.p10, p.p90));
    const [lo, hi] = extent(vals);
    const pad = (hi - lo) * 0.06;
    return scaleLinear<number>({ domain: [lo - pad, hi + pad], range: [top + innerH, top] });
  }, [history, cone, top, innerH]);

  const histD = useMemo(
    () =>
      linePath<SeriesPoint>({
        x: (d) => x(dateToMs(d.t)),
        y: (d) => y(d.v),
        curve: curveMonotoneX,
      })(history) ?? "",
    [history, x, y],
  );
  const band = (lo: keyof ForecastPoint, hi: keyof ForecastPoint) =>
    areaPath<ForecastPoint>({
      x: (d) => x(dateToMs(d.t)),
      y0: (d) => y(d[lo] as number),
      y1: (d) => y(d[hi] as number),
      curve: curveMonotoneX,
    })(cone) ?? "";
  const outerD = useMemo(() => band("p10", "p90"), [cone, x, y]); // eslint-disable-line react-hooks/exhaustive-deps
  const innerD = useMemo(() => band("p25", "p75"), [cone, x, y]); // eslint-disable-line react-hooks/exhaustive-deps
  const medianD = useMemo(
    () =>
      linePath<ForecastPoint>({
        x: (d) => x(dateToMs(d.t)),
        y: (d) => y(d.p50),
        curve: curveMonotoneX,
      })(cone) ?? "",
    [cone, x, y],
  );
  const sampleDs = useMemo(() => {
    if (!samplePaths?.length) return [];
    const gen = linePath<[number, number]>({ x: (d) => d[0], y: (d) => d[1] });
    return samplePaths.slice(0, 24).map((path) => {
      const pts: Array<[number, number]> = [[x(coneT[0]), y(today.v)]];
      path.forEach((v, i) => {
        const t = coneT[i + offset];
        if (t !== undefined) pts.push([x(t), y(v)]);
      });
      return gen(pts) ?? "";
    });
  }, [samplePaths, coneT, offset, x, y, today.v]);

  // Scrub over both the past and the future.
  const allT = useMemo(() => [...histT, ...coneT.slice(1)], [histT, coneT]);
  const xs = useMemo(() => allT.map((t) => x(t)), [allT, x]);
  const { index, handlers } = useScrub(xs, scrub, (i) => {
    if (!onScrub) return;
    if (i === null) onScrub(null);
    else if (i < history.length) onScrub({ t: history[i].t, v: history[i].v });
    else {
      const c = cone[i - history.length + 1];
      onScrub({ t: c.t, range: c });
    }
  });
  const inFuture = index !== null && index >= history.length;
  const futurePoint = inFuture ? cone[index - history.length + 1] : null;
  const pastPoint = index !== null && !inFuture ? history[index] : null;

  const xToday = x(histT[histT.length - 1]);
  const xEnd = x(coneT[coneT.length - 1]);

  // Endpoint labels, nudged so they never overlap.
  const ends = useMemo(() => {
    const items = [
      { key: "high", word: endLabels?.high ?? "High", v: end.p90 },
      { key: "mid", word: endLabels?.mid ?? "Middle", v: end.p50 },
      { key: "low", word: endLabels?.low ?? "Low", v: end.p10 },
    ].map((it) => ({ ...it, ly: y(it.v) }));
    const gap = 30;
    if (items[1].ly - items[0].ly < gap) items[0].ly = items[1].ly - gap;
    if (items[2].ly - items[1].ly < gap) items[2].ly = items[1].ly + gap;
    const over = items[2].ly + 14 - (top + innerH + 16);
    if (over > 0) items.forEach((it) => (it.ly -= over));
    const under = top - 4 - (items[0].ly - 8);
    if (under > 0) items.forEach((it) => (it.ly += under));
    return items;
  }, [end, endLabels, y, top, innerH]);

  const spanDays = (coneT[coneT.length - 1] - histT[0]) / 86_400_000;
  const axisFmt = spanDays > 500 ? formatMonthYear : formatDateShort;
  const drawKey = `${history.length}:${history[0].t}:${end.t}:${cone.length}`;

  const readValue = futurePoint
    ? `${formatValue(futurePoint.p10)} to ${formatValue(futurePoint.p90)}`
    : formatValue((pastPoint ?? today).v);
  const readLabel = futurePoint
    ? `Most simulations by ${fmtDate(futurePoint.t)}`
    : pastPoint
      ? fmtDate(pastPoint.t)
      : todayLabel;

  return (
    <g>
      <defs>
        <clipPath id={`cone-reveal-${uid}`}>
          <motion.rect
            key={drawKey}
            x={0}
            y={0}
            height={h}
            initial={{ width: animate ? 0 : width }}
            animate={{ width }}
            transition={{ duration: animate ? chartTheme.motion.draw : 0, ease: "easeInOut" }}
          />
        </clipPath>
      </defs>

      {showReadout ? (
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
            {readValue}
          </text>
          <text x={M.left} y={43} style={{ fontSize: 13 }} fill={chartTheme.color.label}>
            {readLabel}
          </text>
        </g>
      ) : null}

      {/* "Today" divider */}
      <line
        x1={xToday}
        x2={xToday}
        y1={top - 2}
        y2={top + innerH}
        stroke={chartTheme.color.label}
        strokeOpacity={0.5}
        strokeWidth={chartTheme.stroke.hair}
        strokeDasharray={chartTheme.stroke.dot}
        strokeLinecap="round"
      />
      <text
        x={xToday}
        y={top - 8}
        textAnchor="middle"
        fill={chartTheme.color.label}
        style={labelStyle(chartTheme.font.tick)}
      >
        {todayLabel}
      </text>

      <g clipPath={`url(#cone-reveal-${uid})`}>
        <path d={outerD} fill={color} opacity={chartTheme.opacity.band} />
        <path d={innerD} fill={color} opacity={chartTheme.opacity.bandStrong} />
        {sampleDs.map((d, i) => (
          <motion.path
            key={`${drawKey}-${i}`}
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={0.75}
            strokeLinejoin="round"
            initial={{ opacity: animate ? 0 : 0.16 }}
            animate={{ opacity: 0.16 }}
            transition={{
              duration: chartTheme.motion.fade,
              delay: animate ? 0.35 + i * 0.015 : 0,
            }}
          />
        ))}
        <path
          d={medianD}
          fill="none"
          stroke={color}
          strokeWidth={chartTheme.stroke.line}
          strokeDasharray="1 6"
          strokeLinecap="round"
        />
        <path
          d={histD}
          fill="none"
          stroke={chartTheme.color.ink}
          strokeWidth={chartTheme.stroke.line}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <circle
        cx={xToday}
        cy={y(today.v)}
        r={4}
        fill={chartTheme.color.ink}
        stroke={chartTheme.color.halo}
        strokeWidth={2}
      />

      <motion.g
        key={`ends-${drawKey}`}
        initial={{ opacity: animate ? 0 : 1 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: chartTheme.motion.fade,
          delay: animate ? chartTheme.motion.draw * 0.8 : 0,
        }}
      >
        {ends.map((it) => (
          <g key={it.key}>
            <circle
              cx={xEnd}
              cy={y(it.v)}
              r={3}
              fill={color}
              stroke={chartTheme.color.halo}
              strokeWidth={1.5}
            />
            <text
              x={xEnd + 9}
              y={it.ly - 1}
              fill={chartTheme.color.ink}
              style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
            >
              {formatValue === formatMoney
                ? formatMoney(it.v, { cents: it.v < 20 })
                : formatValue(it.v)}
            </text>
            <text
              x={xEnd + 9}
              y={it.ly + 12}
              fill={toneText(tone)}
              style={{ fontSize: 11, fontWeight: 500 }}
            >
              {it.word}
            </text>
          </g>
        ))}
      </motion.g>

      <g
        aria-hidden="true"
        fill={chartTheme.color.label}
        style={{ fontSize: chartTheme.font.tick, fontVariantNumeric: "tabular-nums" }}
      >
        <text x={M.left} y={h - 5}>
          {axisFmt(history[0].t)}
        </text>
        <text x={xEnd} y={h - 5} textAnchor="end">
          {axisFmt(end.t)}
        </text>
      </g>

      {index !== null ? (
        <g pointerEvents="none">
          <line
            x1={xs[index]}
            x2={xs[index]}
            y1={top - 2}
            y2={top + innerH}
            stroke={chartTheme.color.ink}
            strokeOpacity={0.28}
            strokeWidth={chartTheme.stroke.hair}
          />
          {pastPoint ? (
            <circle
              cx={xs[index]}
              cy={y(pastPoint.v)}
              r={5}
              fill={chartTheme.color.ink}
              stroke={chartTheme.color.halo}
              strokeWidth={2.5}
            />
          ) : null}
          {futurePoint ? (
            <>
              <circle
                cx={xs[index]}
                cy={y(futurePoint.p90)}
                r={3.5}
                fill={color}
                stroke={chartTheme.color.halo}
                strokeWidth={2}
              />
              <circle
                cx={xs[index]}
                cy={y(futurePoint.p50)}
                r={4.5}
                fill={color}
                stroke={chartTheme.color.halo}
                strokeWidth={2}
              />
              <circle
                cx={xs[index]}
                cy={y(futurePoint.p10)}
                r={3.5}
                fill={color}
                stroke={chartTheme.color.halo}
                strokeWidth={2}
              />
            </>
          ) : null}
        </g>
      ) : null}

      {scrub ? (
        <rect
          x={0}
          y={top - 8}
          width={M.left + innerW + 6}
          height={innerH + 8 + M.bottom}
          fill="transparent"
          style={{ touchAction: "pan-y", cursor: "crosshair" }}
          {...handlers}
        />
      ) : null}
    </g>
  );
}
