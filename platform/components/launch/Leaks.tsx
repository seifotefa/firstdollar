"use client";

import { loopLeaks, type LaunchPlan } from "@/lib/launch/plan";

/** The referral loop as a chain, with the people still stuck at each stage. */
export function LeakChain({ plan, maybes }: { plan: LaunchPlan; maybes: string[] }) {
  const { headline, stages } = loopLeaks(plan, maybes);
  if (!stages.length) return null;
  return (
    <section className="mt-8 shadow-frame px-5 py-5">
      <p className="eyebrow text-ink">Where the loop leaks</p>
      <p className="mt-2 text-[16px] leading-6 font-bold">{headline}</p>
      <ol className="mt-4">
        {stages.map((s, i) => (
          <li key={s.id} className="flex gap-3 border-t border-line py-3">
            <span className="grid size-6 shrink-0 place-items-center bg-ink font-mono text-[11px] text-white">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[14px] font-bold">{s.label}</p>
                <p className="font-mono text-[12px] text-muted tabular-nums">{s.of ? `${s.kept}/${s.of}` : "—"}</p>
              </div>
              {s.of === 0 ? (
                <p className="mt-1 text-[13px] text-muted">Waiting on an introduction.</p>
              ) : s.open.length > 0 ? (
                <p className="mt-1 text-[13px] leading-5 text-danger">Still open: {s.open.join(", ")}</p>
              ) : s.kept < s.of ? (
                <p className="mt-1 text-[13px] text-muted">Waiting on the stage above.</p>
              ) : (
                <p className="mt-1 text-[13px] text-muted">Holding. Nothing stuck here.</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
