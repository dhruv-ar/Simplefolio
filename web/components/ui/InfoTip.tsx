"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { glossary, type GlossaryKey } from "@/lib/glossary";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface InfoTipProps {
  /** Glossary key. The popover shows its plain label, definition and analogy. */
  term: GlossaryKey;
  /** Visible label. Defaults to the glossary's plain-English label. */
  children?: React.ReactNode;
  /** Show only the small info icon, with no text label. */
  iconOnly?: boolean;
  className?: string;
}

interface Pos {
  left: number;
  top: number;
  width: number;
}

/**
 * A plain-English explainer that opens on hover, keyboard focus and tap.
 * Hover and focus show it, a click or tap pins it, Escape closes it.
 */
export function InfoTip({ term, children, iconOnly = false, className }: InfoTipProps) {
  const entry = glossary[term];
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const show = () => {
    cancelClose();
    setOpen(true);
  };
  const hide = useCallback(() => {
    cancelClose();
    pinned.current = false;
    setOpen(false);
  }, []);
  const hideSoon = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => {
      if (!pinned.current) setOpen(false);
    }, 120);
  };

  const place = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const container = (btn.closest("dialog[open]") as HTMLElement | null) ?? document.body;
    const inBody = container === document.body;
    const r = btn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(320, vw - 24);
    const popH = popRef.current?.offsetHeight ?? 150;
    let left = r.left + r.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, vw - width - 12));
    const below = r.bottom + 8;
    const top = below + popH > vh - 8 && r.top - 8 - popH > 8 ? r.top - 8 - popH : below;
    const ox = inBody ? window.scrollX : container.scrollLeft;
    const oy = inBody ? window.scrollY : container.scrollTop;
    setHost(container);
    setPos({ left: left + ox, top: top + oy, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // Second pass once the popover has a measured height.
    const raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      hide();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, hide, place]);

  useEffect(() => cancelClose, []);

  const label = children ?? entry.plain;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-no-expand
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={iconOnly ? `What does "${entry.plain}" mean?` : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") show();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") hideSoon();
        }}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          if (pinned.current) {
            hide();
          } else {
            pinned.current = true;
            show();
          }
        }}
        className={cn(
          "inline-flex cursor-help items-center gap-1 rounded-md text-left align-baseline",
          iconOnly
            ? "text-ink-3 hover:text-ink -m-1.5 p-1.5"
            : "decoration-line-strong underline decoration-dotted decoration-1 underline-offset-4",
          className,
        )}
      >
        {iconOnly ? null : <span>{label}</span>}
        <Icon
          name="info"
          size={iconOnly ? 16 : 14}
          className={iconOnly ? undefined : "text-ink-3"}
        />
      </button>
      {open && host
        ? createPortal(
            <div
              ref={popRef}
              id={id}
              role="tooltip"
              onPointerEnter={cancelClose}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") hideSoon();
              }}
              className="border-line bg-surface text-ink shadow-pop absolute z-[1000] rounded-2xl border p-4 text-left"
              style={{
                left: pos?.left ?? 0,
                top: pos?.top ?? 0,
                width: pos?.width ?? 300,
                visibility: pos ? "visible" : "hidden",
              }}
            >
              <p className="text-[15px] leading-snug font-semibold">{entry.plain}</p>
              <p className="text-ink-2 mt-1 text-[14px] leading-snug">{entry.definition}</p>
              <p className="text-ink-2 mt-2 text-[14px] leading-snug">{entry.analogy}</p>
              {entry.term !== entry.plain ? (
                <p className="text-ink-3 mt-2 text-[12px] leading-snug">
                  Finance name: {entry.term}
                </p>
              ) : null}
            </div>,
            host,
          )
        : null}
    </>
  );
}
