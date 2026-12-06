"use client";

import { useEffect, useRef, useState } from "react";
import type { ModelResult } from "@/lib/model/result";

export type LiveRun = {
  /** The last result the model returned without an error. */
  result: ModelResult | null;
  /** When that result came back (ms since epoch). */
  ranAt: number | null;
  /** True while the newest input is waiting or in flight. */
  pending: boolean;
  /** The last run's error, cleared by the next good run. */
  error: string | null;
};

/**
 * Re-runs the model about `delay` ms after the input stops changing. Keeps
 * the last good result through errors and never blocks the page. Runs are
 * not cancelled when the input changes again (a run takes about a second,
 * and numbers can change faster than that); a result older than the one on
 * screen is dropped.
 */
export function useLiveRun(input: Record<string, unknown> | null, delay = 600): LiveRun {
  const key = input ? JSON.stringify(input) : "";
  const [state, setState] = useState<LiveRun>({ result: null, ranAt: null, pending: false, error: null });
  const latestKey = useRef("");
  const sent = useRef(0);
  const shown = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    latestKey.current = key;
    if (!key) return;
    setState((s) => (s.pending ? s : { ...s, pending: true }));
    const timer = setTimeout(async () => {
      const id = ++sent.current;
      const settle = (next: (s: LiveRun) => LiveRun) => {
        if (!alive.current || id < shown.current) return;
        shown.current = id;
        setState((s) => ({ ...next(s), pending: key !== latestKey.current || id !== sent.current }));
      };
      try {
        const res = await fetch("/api/model/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: key });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          const problems: string[] = Array.isArray(body.problems) ? body.problems : [];
          throw new Error([body.error ?? "The model didn't run.", ...problems.slice(0, 2)].join(" "));
        }
        settle(() => ({ result: body.result as ModelResult, ranAt: Date.now(), pending: false, error: null }));
      } catch (e) {
        settle((s) => ({ ...s, error: (e as Error).message }));
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [key, delay]);

  return state;
}

/** Seconds since `at`, ticking once a second. */
export function useSecondsSince(at: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at == null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [at]);
  return at == null ? null : Math.max(0, Math.round((now - at) / 1000));
}
