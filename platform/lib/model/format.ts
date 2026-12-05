import { useEffect, useRef, useState } from "react";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const num = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : compact.format(n));
export const money = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : n >= 1000 ? `$${compact.format(n)}` : `$${Math.round(n)}`;
export const pct = (p: number | null | undefined, digits = 0) =>
  p == null || !Number.isFinite(p) ? "—" : `${(p * 100).toFixed(digits)}%`;
export const times = (v: number) => `×${v >= 10 ? v.toFixed(0) : v.toFixed(2)}`;
export const hours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${Math.round(h * 10) / 10} h`);

/** Eases a number from 0 to `to` over `ms` once `run` is true. */
export function useTween(to: number, ms: number, run: boolean) {
  const [v, setV] = useState(run ? 0 : to);
  const raf = useRef(0);
  useEffect(() => {
    if (!run) {
      setV(to);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setV(to * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [to, ms, run]);
  return v;
}

/** 0 → 1 over `ms` while `run`; 1 when not running (already revealed). */
export function useProgress(ms: number, run: boolean) {
  return useTween(1, ms, run);
}
