import { cn } from "./cn";

export interface SkeletonProps {
  /** CSS width, e.g. 120 or "60%". Default "100%". */
  width?: number | string;
  /** CSS height. Default 16. */
  height?: number | string;
  /** Corner radius in px, or "full" for pills and circles. Default 8. */
  radius?: number | "full";
  className?: string;
}

/** A calm shimmer placeholder. The shimmer stops under prefers-reduced-motion. */
export function Skeleton({ width = "100%", height = 16, radius = 8, className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("skeleton block", className)}
      style={{ width, height, borderRadius: radius === "full" ? 9999 : radius }}
    />
  );
}

export interface SkeletonTextProps {
  lines?: number;
  className?: string;
}

/** A few lines of placeholder text, the last one shorter. */
export function SkeletonText({ lines = 3, className }: SkeletonTextProps) {
  return (
    <span className={cn("flex flex-col gap-2.5", className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={14} width={i === lines - 1 ? "62%" : "100%"} />
      ))}
    </span>
  );
}
