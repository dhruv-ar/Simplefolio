"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui";
import type { SearchResult } from "@/lib/types";
import { fetchApi } from "@/lib/useApi";

/** The one big search box. Type a company or ticker, pick a result, land on its page. */
export function Search({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [resultsFor, setResultsFor] = useState(""); // the query the current results answer
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const latest = useRef("");

  useEffect(() => {
    const q = query.trim();
    latest.current = q;
    if (!q) return;
    const timer = setTimeout(() => {
      setState("loading");
      fetchApi<{ results: SearchResult[] }>(`search?q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (latest.current !== q) return; // a newer search has started
          setResults(r.results);
          setResultsFor(q);
          setActive(0);
          setState("idle");
        })
        .catch(() => latest.current === q && setState("error"));
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  function go(ticker: string) {
    setOpen(false);
    router.push(`/s/${encodeURIComponent(ticker)}`);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (results.length) {
        setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const q = query.trim();
  const shown = q ? results : [];
  // Until the answer for what is typed right now arrives, we are still searching.
  const waiting = q !== resultsFor && state !== "error";
  const showList = open && q.length > 0;
  return (
    <form
      role="search"
      className="relative w-full max-w-[560px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!q) return;
        // Enter picks the highlighted result, or treats the text as a ticker.
        go(showList && shown[active] ? shown[active].ticker : q.toUpperCase());
      }}
    >
      <label htmlFor={`${listId}-input`} className="sr-only">
        Search for a company or ticker
      </label>
      <div className="border-line-strong bg-surface shadow-card focus-within:border-blue flex h-16 items-center gap-3 rounded-full border px-6 transition-colors">
        <Icon name="search" size={22} className="text-ink-3 shrink-0" />
        <input
          id={`${listId}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && shown[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="NVIDIA or NVDA"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="text-ink placeholder:text-ink-3 h-full min-w-0 flex-1 bg-transparent text-[19px] !outline-none"
        />
      </div>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching stocks"
          className="border-line bg-surface shadow-pop absolute inset-x-0 top-[72px] z-30 overflow-hidden rounded-3xl border p-2 text-left"
        >
          {shown.map((r, i) => (
            <li
              key={r.ticker}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                go(r.ticker);
              }}
              className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 py-2 ${i === active ? "bg-surface-2" : ""}`}
            >
              <span className="text-ink min-w-0 truncate text-[16px]">{r.name}</span>
              <span className="text-ink-3 tabular shrink-0 text-[14px] font-semibold">
                {r.ticker}
              </span>
            </li>
          ))}
          {shown.length === 0 ? (
            <li className="text-ink-2 px-4 py-3 text-[15px]" role="status">
              {state === "error"
                ? "Search is not answering right now. Press Enter to open that ticker directly."
                : waiting || state === "loading"
                  ? "Searching…"
                  : `No matches for "${q}". Try the company's name.`}
            </li>
          ) : null}
        </ul>
      ) : null}
    </form>
  );
}
