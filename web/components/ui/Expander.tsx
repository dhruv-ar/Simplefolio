"use client";

import { useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface ExpanderProps {
  /** Button text when closed, e.g. "Learn more" or "Show details". */
  label: string;
  /** Button text when open. Defaults to `label`. */
  openLabel?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  /** Controlled state. Leave undefined for uncontrolled. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** "link" is a small text button, "row" is a full-width section header. */
  variant?: "link" | "row";
  /** Mount the content only after the first open. Default true. */
  lazy?: boolean;
  className?: string;
}

/** Disclosure with an animated height. Closed content is inert and hidden from assistive tech. */
export function Expander({
  label,
  openLabel,
  children,
  defaultOpen = false,
  open: controlled,
  onOpenChange,
  variant = "link",
  lazy = true,
  className,
}: ExpanderProps) {
  const id = useId();
  const reduce = useReducedMotion();
  const [inner, setInner] = useState(defaultOpen);
  const [everOpen, setEverOpen] = useState(defaultOpen);
  const open = controlled ?? inner;
  const mounted = !lazy || everOpen || open;

  const toggle = () => {
    const next = !open;
    if (next) setEverOpen(true);
    if (controlled === undefined) setInner(next);
    onOpenChange?.(next);
  };

  return (
    <div className={className} data-no-expand>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className={cn(
          "inline-flex items-center gap-1.5 text-left",
          variant === "link"
            ? "text-blue-text -mx-1 rounded-md px-1 py-1 text-[15px] font-medium hover:underline"
            : "headline-3 text-ink w-full justify-between py-2",
        )}
      >
        <span>{open ? (openLabel ?? label) : label}</span>
        <Icon
          name="chevronDown"
          size={variant === "link" ? 16 : 22}
          className={cn("transition-transform duration-200", open && "rotate-180")}
        />
      </button>
      <motion.div
        id={id}
        initial={false}
        animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
        transition={{ duration: reduce ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
        style={{ overflow: "hidden" }}
        inert={!open}
        aria-hidden={!open}
      >
        {mounted ? <div className="pt-3">{children}</div> : null}
      </motion.div>
    </div>
  );
}
