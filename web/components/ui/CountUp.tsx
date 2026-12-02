"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { cn } from "./cn";

export interface CountUpProps {
  value: number;
  /** Custom formatter. Client components only (functions cannot cross the server boundary). */
  format?: (n: number) => string;
  /** Used when `format` is not given. */
  decimals?: number;
  prefix?: string;
  suffix?: string;
  /** Seconds. Default 0.7. */
  duration?: number;
  /** Starting number for the first run. Default 0. */
  from?: number;
  className?: string;
}

/**
 * Counts up to `value` when scrolled into view, then animates between values
 * when it changes. Screen readers get the final value only. With
 * prefers-reduced-motion the final value is shown at once.
 */
export function CountUp({
  value,
  format,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 0.7,
  from = 0,
  className,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const reduce = useReducedMotion();
  const current = useRef<number | null>(null);
  const [shown, setShown] = useState(value);

  const fmt = (n: number) =>
    format
      ? format(n)
      : `${prefix}${n.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })}${suffix}`;

  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      current.current = value;
      return;
    }
    const start = current.current ?? from;
    const controls = animate(start, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        current.current = v;
        setShown(v);
      },
    });
    return () => controls.stop();
  }, [inView, value, reduce, duration, from]);

  const display = reduce || !inView ? value : shown;

  return (
    <span ref={ref} className={cn("tabular", className)}>
      <span aria-hidden="true">{fmt(display)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  );
}
