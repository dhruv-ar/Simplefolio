/**
 * Formatting helpers shared by the UI and the chart kit.
 * Conventions: money is plain USD numbers, percentages are fractions
 * (0.12 = 12%), dates are "YYYY-MM-DD" strings read as UTC so a chart never
 * shifts by a day depending on the viewer's time zone.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "YYYY-MM-DD" (or "YYYY-MM") to UTC milliseconds. */
export function dateToMs(t: string): number {
  const y = Number(t.slice(0, 4));
  const m = Number(t.slice(5, 7)) || 1;
  const d = Number(t.slice(8, 10)) || 1;
  return Date.UTC(y, m - 1, d);
}

/** $142.10, $1,240, or $0.52 for small prices. */
export function formatMoney(v: number, opts: { cents?: boolean | "auto" } = {}): string {
  if (!Number.isFinite(v)) return "–";
  const cents = opts.cents ?? "auto";
  const abs = Math.abs(v);
  const digits = cents === true ? 2 : cents === false ? 0 : abs >= 1000 ? 0 : 2;
  const s = abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${v < 0 ? "−" : ""}$${s}`;
}

/** $1.2T, $48.3B, $920M, $12K. */
export function formatCompactMoney(v: number): string {
  if (!Number.isFinite(v)) return "–";
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const fmt = (n: number, unit: string) =>
    `${sign}$${n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)}${unit}`;
  if (abs >= 1e12) return fmt(abs / 1e12, "T");
  if (abs >= 1e9) return fmt(abs / 1e9, "B");
  if (abs >= 1e6) return fmt(abs / 1e6, "M");
  if (abs >= 1e3) return fmt(abs / 1e3, "K");
  return `${sign}$${abs.toFixed(0)}`;
}

/** 0.123 to "12.3%". Pass sign to get "+12.3%". */
export function formatPct(v: number, opts: { digits?: number; sign?: boolean } = {}): string {
  if (!Number.isFinite(v)) return "–";
  const digits = opts.digits ?? (Math.abs(v) >= 0.1 ? 0 : 1);
  const n = Math.abs(v * 100).toFixed(digits);
  const sign = v < 0 ? "−" : opts.sign ? "+" : "";
  return `${sign}${n}%`;
}

/** 24.6 to "24.6x". */
export function formatMultiple(v: number): string {
  if (!Number.isFinite(v)) return "–";
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)}x`;
}

/** "Nov 24, 2026" */
export function formatDate(t: string): string {
  const d = new Date(dateToMs(t));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** "Nov 24" */
export function formatDateShort(t: string): string {
  const d = new Date(dateToMs(t));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Nov 2026" */
export function formatMonthYear(t: string): string {
  const d = new Date(dateToMs(t));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "November" */
export function formatMonthLong(t: string): string {
  return MONTHS_LONG[new Date(dateToMs(t)).getUTCMonth()];
}

export const monthShortNames = MONTHS;
