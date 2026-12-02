"use client";

import { useEffect, useState } from "react";

type State<T> = { data: T | null; error: string | null; loading: boolean };

// One in-flight or finished request per path, shared by every component on the page.
const cache = new Map<string, Promise<unknown>>();

async function request<T>(path: string): Promise<T> {
  const res = await fetch(`/api/${path}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : "We could not load this right now. Please try again in a minute.",
    );
  }
  return (await res.json()) as T;
}

export function fetchApi<T>(path: string): Promise<T> {
  let hit = cache.get(path) as Promise<T> | undefined;
  if (!hit) {
    hit = request<T>(path);
    cache.set(path, hit);
    hit.catch(() => cache.delete(path)); // failed requests can be retried
  }
  return hit;
}

/** Fetch `path` from the API. Pass null to wait (for example until a section is opened). */
export function useApi<T>(path: string | null): State<T> & { retry: () => void } {
  const [state, setState] = useState<State<T> & { path: string | null }>({
    data: null,
    error: null,
    loading: path !== null,
    path,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let live = true;
    fetchApi<T>(path)
      .then((data) => live && setState({ data, error: null, loading: false, path }))
      .catch(
        (e: Error) => live && setState({ data: null, error: e.message, loading: false, path }),
      );
    return () => {
      live = false;
    };
  }, [path, attempt]);

  // While a new path loads, keep showing the previous data instead of flashing a skeleton.
  const stale = state.path !== path;
  return {
    data: state.data,
    error: stale ? null : state.error,
    loading: path !== null && (stale || state.loading),
    retry: () => {
      setState((s) => ({ ...s, error: null, loading: true }));
      setAttempt((n) => n + 1);
    },
  };
}
