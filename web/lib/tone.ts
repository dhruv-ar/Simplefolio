/**
 * Tone is the one vocabulary for meaning-carrying color across Plainly.
 * Color is never used alone: every tone also has a default icon, and callers
 * always pair it with a word.
 */
export type Tone = "positive" | "fair" | "caution" | "negative" | "neutral" | "accent";

export type IconName =
  | "check"
  | "arrowUpRight"
  | "alert"
  | "x"
  | "minus"
  | "info"
  | "arrowUp"
  | "arrowDown"
  | "arrowRight"
  | "chevronDown"
  | "expand"
  | "close"
  | "clock"
  | "calendar"
  | "star"
  | "share"
  | "search"
  | "plus";

const cssName: Record<Tone, string> = {
  positive: "green",
  fair: "lightgreen",
  caution: "amber",
  negative: "red",
  neutral: "gray",
  accent: "blue",
};

/** Raw status color. Use for fills and strokes only, never for text. */
export function toneFill(tone: Tone): string {
  return `var(--${cssName[tone]})`;
}

/** AA-safe text color for this tone on any Plainly surface. */
export function toneText(tone: Tone): string {
  return `var(--${cssName[tone]}-text)`;
}

/** Soft background that pairs with toneText (pills, bands, callouts). */
export function toneTint(tone: Tone): string {
  return `var(--${cssName[tone]}-tint)`;
}

/** Default icon per tone so a status never relies on color alone. */
export const toneIcon: Record<Tone, IconName> = {
  positive: "check",
  fair: "arrowUpRight",
  caution: "alert",
  negative: "x",
  neutral: "minus",
  accent: "info",
};

/** Plain word for a tone, used in generated text alternatives. */
export const toneWord: Record<Tone, string> = {
  positive: "good",
  fair: "fair",
  caution: "caution",
  negative: "weak",
  neutral: "neutral",
  accent: "highlighted",
};

/** Green when up, red when down, gray when flat. */
export function toneForChange(change: number, flatBand = 0): Tone {
  if (change > flatBand) return "positive";
  if (change < -flatBand) return "negative";
  return "neutral";
}
