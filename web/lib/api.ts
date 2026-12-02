// Server-side access to the Plainly API. Browser code uses `useApi` instead,
// which goes through the /api rewrite in next.config.ts.
import { cache } from "react";
import { apiUrl } from "@/lib/apiUrl";
import type { Summary } from "@/lib/types";

const API_URL = apiUrl();

export type SummaryResult =
  { ok: true; data: Summary } | { ok: false; status: number; message: string };

/**
 * The verdict, vital signs and header for one stock.
 *
 * Fetched fresh on every page request: the API keeps its own cache (about 10 ms
 * when warm), and not caching here means a brief outage can never stick to a
 * page. `cache` only shares the one request between the page and its metadata.
 */
export const getSummary = cache(async (ticker: string): Promise<SummaryResult> => {
  try {
    const res = await fetch(`${API_URL}/api/stock/${encodeURIComponent(ticker)}/summary`, {
      cache: "no-store",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { detail?: string } | null;
      return {
        ok: false,
        status: res.status,
        message: typeof body?.detail === "string" ? body.detail : "We could not load this stock.",
      };
    }
    return { ok: true, data: (await res.json()) as Summary };
  } catch {
    return {
      ok: false,
      status: 503,
      message: "We could not reach our data service. Please try again in a minute.",
    };
  }
});
