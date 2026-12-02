"use client";

import { Segmented } from "@/components/ui/Segmented";

export type TimeRange = "1W" | "1M" | "3M" | "6M" | "1Y" | "2Y" | "5Y" | "All";

const spoken: Record<string, string> = {
  "1W": "1 week",
  "1M": "1 month",
  "3M": "3 months",
  "6M": "6 months",
  "1Y": "1 year",
  "2Y": "2 years",
  "5Y": "5 years",
  All: "All time",
};

export interface TimeRangePillsProps<T extends string = TimeRange> {
  value: T;
  onChange: (value: T) => void;
  /** Default: 1W, 1M, 6M, 1Y, 5Y, All. */
  ranges?: readonly T[];
  ariaLabel?: string;
  size?: "sm" | "md";
  /** Stretch across the container. Default true, which suits phones. */
  fullWidth?: boolean;
  className?: string;
}

const defaultRanges = ["1W", "1M", "6M", "1Y", "5Y", "All"] as const;

/** Apple Stocks-style time range control. Use only where time matters. */
export function TimeRangePills<T extends string = TimeRange>({
  value,
  onChange,
  ranges = defaultRanges as unknown as readonly T[],
  ariaLabel = "Time range",
  size = "sm",
  fullWidth = true,
  className,
}: TimeRangePillsProps<T>) {
  return (
    <Segmented<T>
      options={ranges.map((r) => ({ value: r, label: r, ariaLabel: spoken[r] ?? r }))}
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      size={size}
      fullWidth={fullWidth}
      className={className ?? (fullWidth ? "sm:max-w-[360px]" : undefined)}
    />
  );
}
