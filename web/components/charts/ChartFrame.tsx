"use client";

import { useEffect, useId, useRef, useState } from "react";
import { glossary, type GlossaryKey } from "@/lib/glossary";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/Icon";
import { ChartExpandedContext } from "./internal";

export interface ChartFrameProps {
  /** One plain-English sentence, written from the data. The chart proves it. */
  headline: string;
  /** Optional supporting line under the headline. */
  caption?: React.ReactNode;
  /** Controls such as TimeRangePills. Shown under the headline, and again in the full-screen view. */
  actions?: React.ReactNode;
  /** Small print under the chart, e.g. "This is a range of possibilities, not a prediction." */
  footnote?: React.ReactNode;
  /** Glossary key for the "What am I looking at?" explainer in the full-screen view. */
  explain?: GlossaryKey;
  /** Extra sentence for the explainer, or the whole explainer when `explain` is not set. */
  explainText?: string;
  /** Tap or click to open the full-screen view. Default true. */
  expandable?: boolean;
  /** Heading level for the headline. Default 3. */
  headingLevel?: 2 | 3 | 4;
  children: React.ReactNode;
  className?: string;
}

const INTERACTIVE = "[data-no-expand],button,a,input,select,textarea,[role='radio'],[role='tab']";

/**
 * Headline first, chart second. Tap the chart (or use the expand button with a
 * keyboard) to open a full-screen view with a bigger chart and a plain
 * explainer. The full-screen view is a native modal dialog: focus is trapped,
 * Escape closes it, and focus returns to the expand button.
 */
export function ChartFrame({
  headline,
  caption,
  actions,
  footnote,
  explain,
  explainText,
  expandable = true,
  headingLevel = 3,
  children,
  className,
}: ChartFrameProps) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";
  const entry = explain ? glossary[explain] : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    if (!dialog.open) dialog.showModal();
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = prev;
    };
  }, [open]);

  const close = () => {
    dialogRef.current?.close();
  };
  const onClosed = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  // Keep Tab inside the dialog. The native modal already makes the page behind it
  // inert; this also stops focus from stepping out to the browser's own controls.
  const onDialogKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Tab") return;
    const dialog = e.currentTarget;
    const items = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        "button:not([disabled]),a[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex='-1'])",
      ),
    ).filter((el) => el.tabIndex >= 0 && el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  const onBodyClick = (e: React.MouseEvent) => {
    if (!expandable) return;
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    setOpen(true);
  };

  return (
    <figure className={cn("m-0 min-w-0", className)}>
      <figcaption>
        <div className="flex items-start justify-between gap-3">
          <Heading className="text-ink text-[19px] leading-[1.25] font-semibold tracking-[-0.02em] text-balance">
            {headline}
          </Heading>
          {expandable ? (
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Expand chart to full screen"
              title="Expand"
              className="text-ink-3 hover:text-ink hover:bg-surface-2 -mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
            >
              <Icon name="expand" size={18} />
            </button>
          ) : null}
        </div>
        {caption ? <p className="text-ink-2 text-small mt-1">{caption}</p> : null}
      </figcaption>
      {actions ? <div className="mt-3">{actions}</div> : null}
      <div
        className={cn("mt-4", expandable && "cursor-zoom-in")}
        onClick={onBodyClick}
        data-chart-body
      >
        {children}
      </div>
      {footnote ? <p className="text-ink-3 text-caption mt-3">{footnote}</p> : null}

      {expandable ? (
        <dialog
          ref={dialogRef}
          className="chart-dialog"
          aria-labelledby={titleId}
          onClose={onClosed}
          onKeyDown={onDialogKeyDown}
          style={{ "--chart-halo": "var(--bg)" } as React.CSSProperties}
        >
          {open ? (
            <div className="max-w-page mx-auto flex min-h-full w-full flex-col px-4 py-4 sm:px-6 sm:py-8">
              <div className="flex items-start justify-between gap-4">
                <h2 id={titleId} className="headline-2 text-balance">
                  {headline}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  autoFocus
                  aria-label="Close full screen chart"
                  className="bg-surface-2 text-ink hover:bg-line-strong inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              {caption ? <p className="text-ink-2 mt-2">{caption}</p> : null}
              {actions ? <div className="mt-4">{actions}</div> : null}
              <div className="mt-6">
                <ChartExpandedContext.Provider value={true}>
                  {children}
                </ChartExpandedContext.Provider>
              </div>
              {footnote ? <p className="text-ink-3 text-caption mt-4">{footnote}</p> : null}
              {entry || explainText ? (
                <section className="bg-surface-2 mt-8 rounded-[20px] p-5 sm:p-6">
                  <h3 className="eyebrow">What am I looking at?</h3>
                  {entry ? (
                    <>
                      <p className="mt-2 font-semibold">{entry.plain}</p>
                      <p className="text-ink-2 mt-1">{entry.definition}</p>
                      <p className="text-ink-2 mt-2">{entry.analogy}</p>
                    </>
                  ) : null}
                  {explainText ? <p className="text-ink-2 mt-2">{explainText}</p> : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </dialog>
      ) : null}
    </figure>
  );
}
