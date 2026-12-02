import { toneFill, toneText, toneTint, type Tone } from "@/lib/tone";

/**
 * The one shared theme for every Plainly chart, so the whole kit reads as one
 * family. Colors are CSS variables (defined in app/globals.css), which is how
 * light and dark mode work with no chart code.
 */
export const chartTheme = {
  color: {
    /** Neutral ink for history lines, needles and scrub lines. */
    ink: "var(--chart-ink)",
    /** Axis and annotation text. Passes AA on every surface. */
    label: "var(--chart-label)",
    /** Faint guide lines. */
    grid: "var(--chart-grid)",
    /** Empty tracks behind bars, rings and gauges. */
    track: "var(--chart-track)",
    /** Comparison series such as the S&P 500. */
    compare: "var(--chart-compare)",
    /** Halo behind on-chart labels. */
    halo: "var(--chart-halo, var(--surface))",
    surface: "var(--surface)",
    /** Meaning-carrying fills and strokes. */
    tone: toneFill,
    /** AA-safe text in a tone color. */
    toneText,
    toneTint,
  },
  font: {
    family: "inherit",
    tick: 11,
    label: 12,
    value: 13,
    weight: { regular: 400, medium: 500, semibold: 600 },
  },
  stroke: {
    /** Primary lines. */
    line: 2,
    /** Overlays and comparison lines. */
    soft: 1.5,
    hair: 1,
    dash: "3 4",
    dot: "1 5",
  },
  radius: { bar: 6, barSmall: 4, track: 999 },
  space: { top: 20, bottom: 22, side: 2, gap: 8 },
  height: { sm: 160, md: 232, lg: 300 },
  /** All entry animations finish in under 800ms. */
  motion: {
    draw: 0.72,
    grow: 0.55,
    ring: 0.75,
    fade: 0.3,
    stagger: 0.035,
    ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
  },
  opacity: { area: 0.22, band: 0.14, bandStrong: 0.26, muted: 0.35 },
} as const;

export type ChartTone = Tone;

/** Area fill gradient stops for a tone. */
export function areaStops(strong: number = chartTheme.opacity.area): [number, number] {
  return [strong, 0];
}
