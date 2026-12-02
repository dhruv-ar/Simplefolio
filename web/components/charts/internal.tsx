"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { dateToMs } from "@/lib/format";
import { chartTheme } from "./theme";

/** Time series point. t is "YYYY-MM-DD". */
export interface SeriesPoint {
  t: string;
  v: number;
}

/** True inside the full-screen view opened from a ChartFrame. */
export const ChartExpandedContext = createContext(false);

export function useChartExpanded(): boolean {
  return useContext(ChartExpandedContext);
}

/** Charts grow taller in the full-screen view. */
export function useChartHeight(base: number): number {
  const expanded = useChartExpanded();
  return expanded ? Math.round(Math.min(520, Math.max(300, base * 1.65))) : base;
}

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia(REDUCE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * Whether entry animations should run (false under prefers-reduced-motion).
 * The server always answers true so the HTML matches the first client render;
 * React then re-renders at once with the real preference. Motion elements that
 * are server-rendered use `motionKey(animate)` as their key so they remount in
 * their final state when the answer turns out to be false.
 */
export function useChartMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => !window.matchMedia(REDUCE_QUERY).matches,
    () => true,
  );
}

/** Key for server-rendered motion elements. See useChartMotion. */
export function motionKey(animate: boolean, id: string | number = ""): string {
  return `${animate ? "m" : "s"}${id}`;
}

/** Measures the container width with ResizeObserver. 0 until mounted (SSR-safe). */
export function useMeasure<T extends HTMLElement = HTMLDivElement>(): [
  React.RefObject<T | null>,
  number,
] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      setWidth((prev) => (prev === w ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

export interface ChartSvgProps {
  height: number;
  /** Short accessible name, e.g. "NVIDIA price over the past year". */
  ariaLabel: string;
  /** Longer text alternative read after the name. */
  description?: string;
  className?: string;
  children: (width: number) => React.ReactNode;
}

/**
 * Responsive SVG host. Reserves the height before measuring so the page does
 * not jump, and exposes the chart to assistive tech as one image with a text
 * alternative.
 */
export function ChartSvg({ height, ariaLabel, description, className, children }: ChartSvgProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  return (
    <div ref={ref} className={className} style={{ position: "relative", width: "100%", height }}>
      {width > 0 ? (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          style={{ display: "block", overflow: "visible", fontFamily: chartTheme.font.family }}
        >
          {children(width)}
        </svg>
      ) : null}
      {description ? <p className="sr-only">{description}</p> : null}
    </div>
  );
}

/** Index of the value in a sorted array closest to x. */
export function nearestIndex(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  if (hi <= 0) return 0;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid;
    else hi = mid;
  }
  return x - sorted[lo] <= sorted[hi] - x ? lo : hi;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Rough text width for label layout (12px UI font averages about 6.3px per character). */
export function textWidth(s: string, size: number = chartTheme.font.label): number {
  return s.length * size * 0.56 + 2;
}

export function toMs(points: SeriesPoint[]): number[] {
  return points.map((p) => dateToMs(p.t));
}

export function extent(values: number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === Infinity) return [0, 1];
  if (lo === hi) return [lo - 1, hi + 1];
  return [lo, hi];
}

/** Light vibration tick on phones that support it. Safe to call anywhere. */
export function hapticTick(): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(4);
    } catch {
      // Ignored: vibration is a nice-to-have.
    }
  }
}

export interface ScrubState {
  index: number | null;
  handlers: {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerLeave: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    onClickCapture: (e: React.MouseEvent) => void;
  };
}

/**
 * Robinhood-style scrubbing. Hover with a mouse or touch-drag with a finger;
 * the nearest data point is reported. A tap without a drag is left alone so a
 * parent ChartFrame can use it to expand.
 */
export function useScrub(
  xs: number[],
  enabled: boolean,
  onChange?: (index: number | null) => void,
): ScrubState {
  const [index, setIndex] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const update = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = nearestIndex(xs, e.clientX - rect.left);
    if (i !== last.current) {
      last.current = i;
      setIndex(i);
      onChange?.(i);
      if (e.pointerType !== "mouse") hapticTick();
    }
  };
  const clear = () => {
    if (last.current !== null) {
      last.current = null;
      setIndex(null);
      onChange?.(null);
    }
  };

  return {
    index: enabled ? index : null,
    handlers: {
      onPointerDown: (e) => {
        if (!enabled) return;
        start.current = { x: e.clientX, y: e.clientY };
        dragged.current = false;
        if (e.pointerType !== "mouse") update(e);
      },
      onPointerMove: (e) => {
        if (!enabled) return;
        if (e.pointerType !== "mouse" && !start.current) return;
        if (start.current && Math.abs(e.clientX - start.current.x) > 8) dragged.current = true;
        update(e);
      },
      onPointerLeave: () => {
        start.current = null;
        clear();
      },
      onPointerUp: (e) => {
        start.current = null;
        if (e.pointerType !== "mouse") clear();
      },
      onPointerCancel: () => {
        start.current = null;
        clear();
      },
      onClickCapture: (e) => {
        // A drag that ends on the chart should not count as a tap.
        if (dragged.current) {
          e.stopPropagation();
          dragged.current = false;
        }
      },
    },
  };
}

/** Shared style for small on-chart text with a halo so it stays readable over lines. */
export function labelStyle(size: number = chartTheme.font.label): React.CSSProperties {
  return {
    fontSize: size,
    fontWeight: chartTheme.font.weight.medium,
    paintOrder: "stroke",
    stroke: chartTheme.color.halo,
    strokeWidth: 3.5,
    strokeLinejoin: "round",
    fontVariantNumeric: "tabular-nums",
  };
}
