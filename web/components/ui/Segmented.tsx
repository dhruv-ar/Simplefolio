"use client";

import { useId, useRef } from "react";
import { motion } from "motion/react";
import { cn } from "./cn";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  /** Spoken name when the visible label is short, e.g. "1Y" → "1 year". */
  ariaLabel?: string;
}

export interface SegmentedProps<T extends string = string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for screen readers, e.g. "Time range". */
  ariaLabel: string;
  size?: "sm" | "md";
  /** Stretch to the container width with equal segments. */
  fullWidth?: boolean;
  className?: string;
}

/**
 * Apple-style segmented control. Radiogroup semantics: Tab enters the group,
 * arrow keys move and select, Home and End jump to the ends.
 */
export function Segmented<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  fullWidth = false,
  className,
}: SegmentedProps<T>) {
  const groupId = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const move = (index: number) => {
    const next = (index + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        move(index + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        move(index - 1);
        break;
      case "Home":
        e.preventDefault();
        move(0);
        break;
      case "End":
        e.preventDefault();
        move(options.length - 1);
        break;
    }
  };

  const h = size === "sm" ? "h-8 text-[13px]" : "h-9 text-[14px]";
  const px = size === "sm" ? "px-2.5" : "px-3.5";

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-no-expand
      className={cn(
        "bg-surface-2 rounded-full p-0.5",
        fullWidth ? "flex w-full" : "inline-flex max-w-full",
        className,
      )}
    >
      {options.map((opt, i) => {
        const selected = i === activeIndex;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={opt.ariaLabel}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "tabular relative rounded-full font-medium whitespace-nowrap transition-colors",
              h,
              px,
              fullWidth && "min-w-0 flex-1",
              selected ? "text-ink" : "text-ink-2 hover:text-ink",
            )}
          >
            {selected ? (
              <motion.span
                layoutId={`seg-${groupId}`}
                aria-hidden="true"
                className="bg-surface border-line absolute inset-0 rounded-full border shadow-[0_1px_3px_rgba(0,0,0,0.1)]"
                transition={{ type: "spring", stiffness: 520, damping: 40 }}
              />
            ) : null}
            <span className="relative">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
