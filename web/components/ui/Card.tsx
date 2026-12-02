import { cn } from "./cn";

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  /** HTML element to render. Default "div". */
  as?: "div" | "section" | "article" | "li";
  /** md = 24px padding, lg = 24px on phones and 32px from 640px up, none = no padding. */
  padding?: "none" | "md" | "lg";
  /** "plain" has a soft border and shadow, "subtle" is a quiet filled panel. */
  variant?: "plain" | "subtle";
}

const pad = { none: "", md: "p-6", lg: "p-6 sm:p-8" } as const;

export function Card({
  as: Tag = "div",
  padding = "lg",
  variant = "plain",
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={cn(
        "rounded-card",
        variant === "plain"
          ? "bg-surface border-line shadow-card border"
          : "bg-surface-2 border border-transparent",
        pad[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
