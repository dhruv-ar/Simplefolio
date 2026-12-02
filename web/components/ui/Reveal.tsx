"use client";

import { useEffect, useRef } from "react";
import { cn } from "./cn";

export interface RevealProps {
  children: React.ReactNode;
  /** Delay in milliseconds, for gentle staggering. */
  delay?: number;
  as?: "div" | "section" | "li";
  className?: string;
}

/**
 * Gentle fade and slide when the element scrolls into view.
 * Content that is already on screen when the page loads is never hidden, so
 * the page works without JavaScript and the first screen does not flash.
 * Under prefers-reduced-motion nothing moves.
 */
export function Reveal({ children, delay = 0, as: Tag = "div", className }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset.reveal = "hidden";
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.reveal = "shown";
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
      }}
      className={cn("reveal", className)}
      style={delay ? ({ "--reveal-delay": `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </Tag>
  );
}
