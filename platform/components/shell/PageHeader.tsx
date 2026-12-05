"use client";

import { ArrowRight, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { STEPS, stepState } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";

/**
 * Top bar: step number and title on the left, actions on the right. Every open step also gets a
 * way forward: "Next: <step>" (marks this one done and moves on), or "Finish" on the last step.
 * Pass `next={false}` when the page has its own, or `beforeNext` to save something first.
 */
export function PageHeader({
  title,
  actions,
  next = true,
  beforeNext,
}: {
  title: string;
  actions?: ReactNode;
  next?: boolean;
  beforeNext?: () => void;
}) {
  const router = useRouter();
  const { completed, completeStep, ready } = useProfile();
  const index = STEPS.findIndex((s) => s.title === title);
  const step = STEPS[index];
  const after = STEPS[index + 1];
  const open = ready && step && stepState(step.id, completed) !== "locked";
  const done = step ? completed.includes(step.id) : false;

  const go = () => {
    if (!step) return;
    beforeNext?.();
    completeStep(step.id);
    if (after) router.push(after.href);
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-6">
      <div className="eyebrow flex min-w-0 items-center gap-2.5">
        {index >= 0 && <span className="text-ink">Step {String(index + 1).padStart(2, "0")}</span>}
        {index >= 0 && <span className="h-px w-5 bg-line-strong" />}
        <span className="truncate">{title}</span>
      </div>
      <div className="flex items-center gap-2">
        {actions}
        {next && open && (
          <button type="button" onClick={go} disabled={!after && done} className="btn btn-primary btn-sm whitespace-nowrap">
            {after ? (
              <>
                <span className="hidden sm:inline">Next: {after.title.toLowerCase()}</span>
                <span className="sm:hidden">Next</span>
                <ArrowRight className="size-3.5" strokeWidth={2.5} />
              </>
            ) : (
              <>
                <Check className="size-3.5" strokeWidth={2.5} /> {done ? "Finished" : "Finish"}
              </>
            )}
          </button>
        )}
      </div>
    </header>
  );
}
