"use client";

import { useMemo } from "react";
import { formatMoney, formatPct, monthShortNames } from "@/lib/format";
import { clamp, useMeasure } from "./internal";
import { chartTheme } from "./theme";

/** Cell fill: a status color mixed into the surface. Capped so text stays AA in both themes. */
function cellFill(positive: boolean, intensity: number): string {
  const pct = Math.round(14 + clamp(intensity, 0, 1) * 41);
  return `color-mix(in srgb, var(--${positive ? "green" : "red"}) ${pct}%, var(--surface))`;
}

export interface MonthHeatmapDatum {
  /** "YYYY-MM" */
  month: string;
  /** Return for the month as a fraction, e.g. 0.062. */
  value: number;
}

export interface MonthHeatmapProps {
  data: MonthHeatmapDatum[];
  /** "row" is one line of months (best for the last 12), "calendar" is one row per year. Default "auto". */
  layout?: "auto" | "row" | "calendar";
  format?: (v: number) => string;
  ariaLabel?: string;
}

/**
 * Monthly returns as green and red squares. Each square also carries a plus or
 * minus sign (and the number when there is room), so it never relies on color alone.
 */
export function MonthHeatmap({
  data,
  layout = "auto",
  format = (v) => formatPct(v, { sign: true, digits: 0 }),
  ariaLabel = "Monthly returns",
}: MonthHeatmapProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const mode = layout === "auto" ? (data.length <= 12 ? "row" : "calendar") : layout;
  const maxAbs = useMemo(() => Math.max(0.0001, ...data.map((d) => Math.abs(d.value))), [data]);

  const up = data.filter((d) => d.value > 0).length;
  const summary = `Up in ${up} of ${data.length} months. ${data
    .map(
      (d) =>
        `${monthShortNames[Number(d.month.slice(5, 7)) - 1]} ${d.month.slice(0, 4)}: ${format(d.value)}`,
    )
    .join(", ")}.`;

  const gap = 3;
  const yearCol = mode === "calendar" ? 38 : 0;
  const cols = mode === "calendar" ? 12 : Math.max(1, data.length);
  const cellW = width > 0 ? (width - yearCol - gap * (cols - 1)) / cols : 0;
  const roomy = cellW >= 44;
  const cellH = mode === "calendar" ? (roomy ? 34 : 26) : roomy ? 44 : 34;

  const cell = (d: MonthHeatmapDatum | undefined, key: string) => {
    if (!d) return <div key={key} style={{ height: cellH }} />;
    const pos = d.value >= 0;
    const name = `${monthShortNames[Number(d.month.slice(5, 7)) - 1]} ${d.month.slice(0, 4)}`;
    return (
      <div
        key={key}
        title={`${name}: ${format(d.value)}`}
        className="tabular flex items-center justify-center font-semibold"
        style={{
          height: cellH,
          borderRadius: roomy ? 8 : 6,
          background: cellFill(pos, Math.abs(d.value) / maxAbs),
          color: "var(--text)",
          fontSize: roomy ? 12 : 11,
        }}
      >
        {roomy ? format(d.value) : pos ? "+" : "−"}
      </div>
    );
  };

  let body: React.ReactNode = null;
  if (width > 0 && mode === "row") {
    body = (
      <div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap }}>
          {data.map((d) => cell(d, d.month))}
        </div>
        <div
          className="text-ink-3 mt-1.5 text-center text-[11px]"
          style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap }}
        >
          {data.map((d) => {
            const m = monthShortNames[Number(d.month.slice(5, 7)) - 1];
            return <span key={d.month}>{roomy ? m : m[0]}</span>;
          })}
        </div>
      </div>
    );
  } else if (width > 0) {
    const years = Array.from(new Set(data.map((d) => d.month.slice(0, 4)))).sort();
    const byMonth = new Map(data.map((d) => [d.month, d]));
    body = (
      <div style={{ display: "grid", gap }}>
        <div
          className="text-ink-3 text-center text-[11px]"
          style={{
            display: "grid",
            gridTemplateColumns: `${yearCol - gap}px repeat(12, 1fr)`,
            gap,
          }}
        >
          <span />
          {monthShortNames.map((m) => (
            <span key={m}>{roomy ? m : m[0]}</span>
          ))}
        </div>
        {years.map((yr) => (
          <div
            key={yr}
            style={{
              display: "grid",
              gridTemplateColumns: `${yearCol - gap}px repeat(12, 1fr)`,
              gap,
              alignItems: "center",
            }}
          >
            <span className="text-ink-3 tabular text-[12px]">{yr}</span>
            {Array.from({ length: 12 }, (_, i) =>
              cell(byMonth.get(`${yr}-${String(i + 1).padStart(2, "0")}`), `${yr}-${i}`),
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${ariaLabel}. ${summary}`}
      style={{ width: "100%", minHeight: cellH }}
    >
      <div aria-hidden="true">{body}</div>
    </div>
  );
}

export interface TableHeatmapProps {
  /** Row header labels, top to bottom. */
  rowLabels: string[];
  /** Column header labels, left to right. */
  colLabels: string[];
  /** values[row][col] */
  values: number[][];
  /** Plain name for what the rows vary, e.g. "Return investors expect". */
  rowTitle?: string;
  /** Plain name for what the columns vary, e.g. "Yearly growth". */
  colTitle?: string;
  format?: (v: number) => string;
  /** Cells above this number are green and cells below are red, e.g. today's price. */
  reference?: number;
  /** Outlined cell, e.g. the base-case assumption. */
  highlight?: { row: number; col: number };
  /** Visible caption under the table. */
  caption?: React.ReactNode;
  ariaLabel?: string;
}

/**
 * A real table tinted like a heatmap, used for the DCF sensitivity grid.
 * Each cell shows its number, so color only adds emphasis.
 */
export function TableHeatmap({
  rowLabels,
  colLabels,
  values,
  rowTitle,
  colTitle,
  format = (v) => formatMoney(v, { cents: false }),
  reference,
  highlight,
  caption,
  ariaLabel,
}: TableHeatmapProps) {
  const flat = values.flat();
  const lo = Math.min(...flat);
  const hi = Math.max(...flat);
  const maxDiff =
    reference !== undefined ? Math.max(0.0001, ...flat.map((v) => Math.abs(v - reference))) : 1;

  const fill = (v: number) => {
    if (reference !== undefined) return cellFill(v >= reference, Math.abs(v - reference) / maxDiff);
    const t = hi === lo ? 0.5 : (v - lo) / (hi - lo);
    return `color-mix(in srgb, var(--blue) ${Math.round(8 + t * 40)}%, var(--surface))`;
  };

  return (
    <div className="w-full">
      {rowTitle || colTitle ? (
        <p
          className="text-ink-3 mb-2 flex justify-between gap-3 text-[12px] leading-tight"
          aria-hidden="true"
        >
          <span>{rowTitle ? `↓ ${rowTitle}` : ""}</span>
          <span className="text-right">{colTitle ? `${colTitle} →` : ""}</span>
        </p>
      ) : null}
      <table
        aria-label={ariaLabel}
        className="tabular w-full table-fixed border-separate text-center text-[12px] sm:text-[13px]"
        style={{ borderSpacing: 3 }}
      >
        <thead>
          <tr>
            <th scope="col" className="w-[15%]">
              <span className="sr-only">{rowTitle ?? "Row"}</span>
            </th>
            {colLabels.map((c) => (
              <th key={c} scope="col" className="text-ink-2 pb-1 font-medium">
                {colTitle ? <span className="sr-only">{colTitle} </span> : null}
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {values.map((row, r) => (
            <tr key={rowLabels[r]}>
              <th scope="row" className="text-ink-2 px-0.5 text-left font-medium">
                {rowTitle ? <span className="sr-only">{rowTitle} </span> : null}
                {rowLabels[r]}
              </th>
              {row.map((v, c) => {
                const on = highlight?.row === r && highlight?.col === c;
                return (
                  <td
                    key={c}
                    className={on ? "font-bold" : "font-medium"}
                    style={{
                      background: fill(v),
                      color: "var(--text)",
                      borderRadius: 8,
                      padding: "9px 2px",
                      boxShadow: on ? `inset 0 0 0 2px ${chartTheme.color.ink}` : undefined,
                    }}
                  >
                    {format(v)}
                    {on ? <span className="sr-only"> (our main estimate)</span> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {caption ? <p className="text-ink-3 text-caption mt-2">{caption}</p> : null}
    </div>
  );
}
