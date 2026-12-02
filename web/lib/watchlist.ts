"use client";

import { useCallback, useSyncExternalStore } from "react";

// The watchlist lives in this browser only (v1). Accounts and alerts come in v2.
const KEY = "plainly.watchlist";
const EVENT = "plainly:watchlist";
const EMPTY: string[] = [];
let cachedRaw: string | null = null;
let cachedList: string[] = EMPTY;

function read(): string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY; // private mode or storage blocked: behave as an empty list
  }
  if (raw === cachedRaw) return cachedList;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedList = Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === "string")
      : EMPTY;
  } catch {
    cachedList = EMPTY;
  }
  return cachedList;
}

function write(list: string[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: nothing to save */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const MAX_WATCHLIST = 20;

export function useWatchlist() {
  const tickers = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((ticker: string) => {
    const current = read();
    write(
      current.includes(ticker)
        ? current.filter((t) => t !== ticker)
        : [ticker, ...current].slice(0, MAX_WATCHLIST),
    );
  }, []);
  const remove = useCallback((ticker: string) => write(read().filter((t) => t !== ticker)), []);
  return { tickers, toggle, remove, has: (ticker: string) => tickers.includes(ticker) };
}
