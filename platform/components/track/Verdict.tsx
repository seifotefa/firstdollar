"use client";

import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import type { AfterLaunch } from "@/lib/track/types";
import { useSecondsSince, type LiveRun } from "@/lib/track/useLiveRun";

const LABELS: Record<AfterLaunch["verdict"], string> = {
  too_early: "Too early",
  keep: "Keep",
  next_product: "Next product",
  pivot: "Pivot",
};

/** "Updated 3s ago", or a quiet error that keeps the last result on screen. */
export function LiveStatus({ run }: { run: LiveRun }) {
  const ago = useSecondsSince(run.ranAt);
  return (
    <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted" aria-live="polite">
      {run.pending && <Loader2 className="size-3 animate-spin" />}
      {run.error ? (
        <span className="text-danger">
          Couldn&apos;t update{run.result ? ", showing the last result" : ""}. {run.error}
        </span>
      ) : run.pending && ago == null ? (
        "Running the model"
      ) : ago != null ? (
        `Updated ${ago < 2 ? "just now" : `${ago}s ago`}`
      ) : null}
    </p>
  );
}

/** The reason line as the engine wrote it, with the product to launch next picked out. */
function Reason({ text, highlight }: { text: string; highlight: string | null }) {
  if (!highlight || !text.includes(highlight)) return <>{text}</>;
  const parts = text.split(highlight);
  const out: ReactNode[] = [];
  parts.forEach((p, i) => {
    out.push(p);
    if (i < parts.length - 1) out.push(<mark key={i} className="bg-ink px-1 text-white">{highlight}</mark>);
  });
  return <>{out}</>;
}

/** The after-launch verdict: too early, keep, next product or pivot, with the engine's own reason. */
export function VerdictCard({ verdict, hasNumbers, run }: { verdict: AfterLaunch | null | undefined; hasNumbers: boolean; run: LiveRun }) {
  return (
    <section className="mt-10 shadow-frame px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="eyebrow text-ink">The model&apos;s verdict</p>
        <LiveStatus run={run} />
      </div>
      {verdict ? (
        <div key={verdict.verdict} className="animate-rise">
          <p className="display mt-3 text-[44px] leading-none uppercase sm:text-[56px]">{LABELS[verdict.verdict]}</p>
          {verdict.switch_to && (
            <p className="mt-3 text-[14px]">
              <span className="eyebrow mr-2 text-[10px]">{verdict.verdict === "pivot" ? "Switch to" : "Launch next"}</span>
              <span className="bg-ink px-1.5 py-0.5 font-bold text-white">{verdict.switch_to}</span>
            </p>
          )}
          <p className="mt-4 max-w-[680px] text-[15px] leading-6">
            <Reason text={verdict.reason} highlight={verdict.switch_to} />
          </p>
          {verdict.pivot_brief && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="eyebrow text-[10px]">What the next idea needs</p>
              <p className="mt-1.5 text-[14px] leading-6 text-ink-soft">{verdict.pivot_brief.brief}</p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[15px] leading-6 text-muted">
          {hasNumbers
            ? "Waiting for the model. Your numbers are saved."
            : "Enter your launch numbers below, day by day. The model says whether to keep going, launch the next product or change course."}
        </p>
      )}
    </section>
  );
}
