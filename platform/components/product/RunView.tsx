"use client";

import { useEffect, useMemo, useState } from "react";
import { num, pct } from "@/lib/model/format";
import type { ModelResult, Ticket } from "@/lib/model/result";
import { PRODUCT_TYPES } from "@/lib/model/input";

/**
 * The model's run as one picture: a lane per product idea. Simulated months
 * fill in as dots (black = it sold at least once), ideas that don't fit the
 * hours drop out, the lanes sort into rank, and the stress test marks the
 * winner. Every number comes from the run's output.
 */

export const STAGES = [
  { id: "reach", label: "Reach", ms: 1600 },
  { id: "simulate", label: "Simulate", ms: 4400 },
  { id: "fit", label: "Hours", ms: 1600 },
  { id: "rank", label: "Rank", ms: 1600 },
  { id: "test", label: "Stress test", ms: 2400 },
] as const;

const DOTS = 100;
const LANE = 88;

/** Deterministic shuffle of 0..n-1, so a replay looks the same. */
function order(n: number, seed: number) {
  const a = Array.from({ length: n }, (_, i) => i);
  let s = seed || 1;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const typeLabel = (t: string) => PRODUCT_TYPES.find((p) => p.value === t)?.label ?? t;
const out = (t: Ticket, calls: boolean) =>
  !t.feasible ? (t.type === "meeting" && !calls ? "No calls" : "Not feasible") : !t.within_time_budget ? "Too many hours" : null;

type Props = {
  result: ModelResult;
  inputOrder: string[];
  calls: boolean;
  /** Stage playing now; STAGES.length means finished. */
  stage: number;
};

export function RunView({ result, inputOrder, calls, stage }: Props) {
  const tickets = useMemo(() => {
    const idx = new Map(inputOrder.map((n, i) => [n, i]));
    return [...result.tickets].sort((a, b) => (idx.get(a.name) ?? 99) - (idx.get(b.name) ?? 99));
  }, [result.tickets, inputOrder]);
  const ranked = useMemo(() => [...tickets].sort((a, b) => a.rank - b.rank), [tickets]);

  const at = (id: (typeof STAGES)[number]["id"]) => STAGES.findIndex((s) => s.id === id);
  const simDone = stage > at("simulate");
  const filtered = stage > at("fit") || stage === at("fit");
  const sorted = stage >= at("rank");
  const tested = stage >= at("test");

  // Simulation progress, 0 → 1 during the simulate stage.
  const [sim, setSim] = useState(simDone ? 1 : 0);
  useEffect(() => {
    if (stage !== at("simulate")) {
      setSim(stage > at("simulate") ? 1 : 0);
      return;
    }
    const start = performance.now();
    const ms = STAGES[at("simulate")].ms - 600;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setSim(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const reach = result.signals?.reach;
  const warm = result.warm_network?.applied ? result.warm_network : null;
  const budget = result.hours_budget_30_days;
  const dropped = tickets.filter((t) => out(t, calls)).length;
  const stab = result.stability;
  const top = ranked[0];
  const runnerUp = stab?.top_share
    ? Object.entries(stab.top_share).filter(([n]) => n !== top?.name).sort((a, b) => b[1] - a[1])[0]
    : undefined;

  const status = [
    reach?.centre && reach.source !== "none"
      ? `Each launch reaches about ${num(reach.centre)} people${warm ? `, plus ${warm.reachable_contacts} you can message` : ""}.`
      : warm
        ? `No audience yet. ${warm.reachable_contacts} people you can message directly.`
        : "No audience yet.",
    `${Math.round(sim * result.n_draws).toLocaleString()} simulated months per idea.`,
    dropped ? `${dropped} of ${tickets.length} don't fit your ${budget} hours this month.` : `All ${tickets.length} fit your ${budget} hours this month.`,
    "Ranked by chance of a first sale.",
    stab ? `Held #1 in ${pct(stab.p_top_unchanged)} of ${stab.runs.toLocaleString()} runs with the assumptions shaken.` : "Done.",
  ];

  return (
    <div>
      {/* Stepper */}
      <div className="flex gap-[3px]">
        {STAGES.map((s, i) => (
          <div key={s.id} className="flex-1">
            <div className="h-1 bg-line">
              <div
                className="h-full bg-ink transition-[width] ease-linear"
                style={{ width: i < stage ? "100%" : i === stage ? "100%" : "0%", transitionDuration: i === stage ? `${s.ms}ms` : "0ms" }}
              />
            </div>
            <p className={`eyebrow mt-2 ${i <= stage ? "text-ink" : "text-faint"}`}>{s.label}</p>
          </div>
        ))}
      </div>
      <p key={Math.min(stage, STAGES.length - 1)} className="mt-4 min-h-6 animate-rise text-[15px] font-medium">
        {status[Math.min(stage, STAGES.length - 1)]}
      </p>

      {/* Lanes */}
      <div className="relative mt-6" style={{ height: tickets.length * LANE }}>
        {tickets.map((t, i) => {
          const pos = sorted ? ranked.indexOf(t) : i;
          const reason = filtered ? out(t, calls) : null;
          return (
            <Lane
              key={t.name}
              t={t}
              y={pos * LANE}
              sim={sim}
              seed={i + 7}
              reason={reason}
              rank={sorted ? t.rank : null}
              winner={tested && t === top}
              hold={tested && t === top ? stab?.p_top_unchanged : undefined}
            />
          );
        })}
      </div>
      {tested && runnerUp && runnerUp[1] > 0.25 && (
        <p className="mt-3 animate-rise text-[13px] text-muted">
          Close call: {runnerUp[0]} came out on top in {pct(runnerUp[1])} of the shaken runs.
        </p>
      )}
    </div>
  );
}

function Lane({
  t,
  y,
  sim,
  seed,
  reason,
  rank,
  winner,
  hold,
}: {
  t: Ticket;
  y: number;
  sim: number;
  seed: number;
  reason: string | null;
  rank: number | null;
  winner: boolean;
  hold?: number;
}) {
  const hits = Math.round(t.p_at_least_one_sale * DOTS);
  const isHit = useMemo(() => {
    const o = order(DOTS, seed * 31);
    const set = new Set(o.slice(0, hits));
    return Array.from({ length: DOTS }, (_, i) => set.has(i));
  }, [hits, seed]);
  const reveal = useMemo(() => order(DOTS, seed * 97), [seed]);
  const shown = Math.floor(sim * DOTS);
  const revealedHits = isHit.filter((h, i) => h && reveal[i] < shown).length;

  return (
    <div
      className="absolute inset-x-0 flex items-center gap-4 border-b border-line transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.6,0,0.2,1)]"
      style={{ height: LANE, transform: `translateY(${y}px)`, opacity: reason ? 0.35 : 1 }}
    >
      <span className="w-6 shrink-0 font-mono text-[12px] text-muted tabular-nums">{rank ? `#${rank}` : ""}</span>
      <div className="w-[34%] min-w-0 shrink-0 sm:w-[30%]">
        <p className={`truncate text-[14px] ${winner ? "font-black" : "font-semibold"}`} title={t.name}>
          {t.name}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-muted">
          {reason ? (
            <span className="font-bold text-ink uppercase tracking-[0.06em]">{reason}</span>
          ) : (
            <>
              {typeLabel(t.type)} · ${Math.round(t.price)} · {Math.round(t.creator_hours)}h
            </>
          )}
        </p>
      </div>
      <div className="grid min-w-0 flex-1 grid-cols-[repeat(25,minmax(0,1fr))] gap-[3px]" aria-hidden>
        {isHit.map((h, i) => {
          const on = reveal[i] < shown;
          return (
            <span
              key={i}
              className={`aspect-square transition-colors duration-200 ${on ? (h ? "bg-ink" : "bg-line") : "bg-transparent shadow-[inset_0_0_0_1px_var(--color-line)]"}`}
            />
          );
        })}
      </div>
      <div className="w-16 shrink-0 text-right">
        <p className={`display tabular-nums ${winner ? "text-[28px]" : "text-[22px]"}`}>{revealedHits}%</p>
        {hold != null && <p className="animate-rise font-mono text-[10px] text-muted">held {pct(hold)}</p>}
      </div>
    </div>
  );
}
