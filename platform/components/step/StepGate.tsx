"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { STEPS, stepState, type StepId } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";

/** Shows a step only once the steps before it are done; otherwise points back to the open one. */
export function StepGate({ step, children }: { step: StepId; children: ReactNode }) {
  const { completed, ready } = useProfile();
  if (!ready) return null;
  if (stepState(step, completed) !== "locked") return <>{children}</>;

  const open = STEPS.find((s) => stepState(s.id, completed) === "current") ?? STEPS[0];
  return (
    <div className="grid h-full place-items-center px-6">
      <div className="max-w-sm text-center">
        <p className="text-[24px] font-semibold tracking-[-0.03em]">Finish {open.title.toLowerCase()} first</p>
        <p className="mt-2 text-[14px] leading-6 text-muted">Each step uses what you told us in the one before it.</p>
        <Link href={open.href} className="btn btn-primary mt-6">
          Go to {open.title.toLowerCase()}
        </Link>
      </div>
    </div>
  );
}
