"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, StatusPill } from "@/components/ui";
import { formatMoney, formatPct } from "@/lib/format";
import { toneForChange } from "@/lib/tone";
import type { Summary } from "@/lib/types";
import { useWatchlist } from "@/lib/watchlist";

/** Company logo, falling back to the ticker's first letter if the image is missing. */
export function Logo({ src, name, size = 48 }: { src: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="bg-surface-2 border-line text-ink-2 flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {failed ? (
        name.charAt(0)
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- remote logos of unknown size; a plain img with a fallback is the simplest safe option
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          className="h-full w-full object-contain p-1.5"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function ChangeLine({ s }: { s: Summary }) {
  if (s.change === null || s.change_pct === null) return null;
  const tone = toneForChange(s.change_pct, 0.0005);
  const up = s.change >= 0;
  return (
    <p
      className={`tabular text-[17px] font-semibold ${tone === "positive" ? "text-green-text" : tone === "negative" ? "text-red-text" : "text-ink-2"}`}
    >
      <Icon
        name={up ? "arrowUp" : "arrowDown"}
        size={15}
        strokeWidth={2.4}
        className="-mt-0.5 mr-1 inline"
      />
      {formatMoney(Math.abs(s.change))} ({formatPct(Math.abs(s.change_pct), { digits: 2 })}){" "}
      <span className="text-ink-3 font-normal">{up ? "up" : "down"} today</span>
    </p>
  );
}

export function WatchButton({ ticker, name }: { ticker: string; name: string }) {
  const { has, toggle } = useWatchlist();
  const saved = has(ticker);
  return (
    <button
      type="button"
      onClick={() => toggle(ticker)}
      aria-pressed={saved}
      className="border-line-strong text-ink hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-colors"
    >
      <Icon name="star" size={17} className={saved ? "text-amber fill-current" : ""} />
      {saved ? "Saved" : "Save"}
      <span className="sr-only">
        {saved ? `${name} is on your watchlist. Remove it` : `Add ${name} to your watchlist`}
      </span>
    </button>
  );
}

export function ShareButton({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // the share sheet was closed: fall through to copying the link
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 2400);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="bg-ink text-bg inline-flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-opacity hover:opacity-85"
    >
      <Icon name={copied ? "check" : "share"} size={17} />
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </button>
  );
}

export function StockHeader({ s }: { s: Summary }) {
  return (
    <header className="pt-8 pb-2 sm:pt-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Logo src={s.logo_url} name={s.name} />
          <div className="min-w-0">
            <h1 className="headline-2 truncate">{s.name}</h1>
            <p className="text-ink-3 text-[15px]">
              {s.ticker}
              {s.exchange ? ` · ${s.exchange}` : ""}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <WatchButton ticker={s.ticker} name={s.name} />
          <ShareButton title={`${s.name} on Plainly`} text={s.verdict.headline} />
        </div>
      </div>
      <p className="headline-1 tabular mt-6">{formatMoney(s.price)}</p>
      <ChangeLine s={s} />
      {s.description ? (
        <p className="text-ink-2 mt-4 max-w-[52ch] text-[19px] leading-snug">{s.description}</p>
      ) : null}
    </header>
  );
}

/** Compact bar that slides in once the main header has scrolled away. */
export function StickyBar({ s }: { s: Summary }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const target = document.getElementById("stock-header-end");
    if (!target) return;
    const io = new IntersectionObserver(([entry]) =>
      setShow(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);
  const tone = s.change_pct === null ? "neutral" : toneForChange(s.change_pct, 0.0005);
  return (
    <div
      aria-hidden={!show}
      inert={!show}
      className={`border-line bg-bg/85 fixed inset-x-0 top-0 z-40 border-b backdrop-blur-xl transition-transform duration-200 motion-reduce:transition-none ${show ? "translate-y-0" : "-translate-y-full"}`}
    >
      <div className="max-w-page mx-auto flex h-13 items-center gap-3 px-4 sm:px-6">
        <span className="text-ink text-[15px] font-bold">{s.ticker}</span>
        <span className="tabular text-ink text-[15px]">{formatMoney(s.price)}</span>
        {s.change_pct !== null ? (
          <span
            className={`tabular text-[14px] font-semibold ${tone === "positive" ? "text-green-text" : tone === "negative" ? "text-red-text" : "text-ink-2"}`}
          >
            {s.change_pct >= 0 ? "+" : "−"}
            {formatPct(Math.abs(s.change_pct), { digits: 1 })}
          </span>
        ) : null}
        <span className="ml-auto min-w-0">
          <StatusPill tone={s.verdict.tone} size="sm">
            {s.verdict.label}
          </StatusPill>
        </span>
      </div>
    </div>
  );
}
