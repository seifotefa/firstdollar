"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Lock, RotateCcw } from "lucide-react";
import { STEPS, stepState, type StepState } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { Logo } from "./Logo";

export function Sidebar() {
  const pathname = usePathname();
  const { completed, demo, profile, reset, ready } = useProfile();
  const doneCount = ready ? completed.length : 0;

  return (
    <aside className="hidden h-dvh w-[260px] shrink-0 flex-col border-r border-line bg-sidebar md:flex">
      <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
        <Logo />
        <span className="text-[15px] font-semibold tracking-[-0.02em]">First Dollar</span>
      </div>

      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-ink">Your path</span>
          <span className="text-[12px] text-muted tabular-nums">
            {doneCount} of {STEPS.length} done
          </span>
        </div>
        <div className="mt-2.5 flex gap-1">
          {STEPS.map((s, i) => (
            <span
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < doneCount ? "bg-ink" : "bg-line"}`}
            />
          ))}
        </div>
      </div>

      <nav className="px-2">
        <ol className="space-y-px">
          {STEPS.map((step, i) => {
            const state: StepState = ready ? stepState(step.id, completed) : i === 0 ? "current" : "locked";
            return (
              <li key={step.id}>
                <StepRow
                  href={step.href}
                  index={i + 1}
                  title={step.title}
                  hint={step.hint}
                  state={state}
                  active={pathname === step.href}
                />
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-auto space-y-2 border-t border-line p-2">
        {ready && demo && (
          <div className="rounded-xl bg-white p-3 text-[12px] leading-relaxed shadow-border">
            <span className="font-medium text-ink">Demo persona.</span>{" "}
            <span className="text-muted">
              {profile.creator?.name ?? "This creator"} is fictional; numbers are anchored to Stan&apos;s creator tier
              data.
            </span>
          </div>
        )}
        <button
          type="button"
          disabled={!ready || (doneCount === 0 && !demo)}
          onClick={() => {
            reset();
            window.location.assign("/about");
          }}
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="size-3.5" strokeWidth={1.75} />
          Start over
        </button>
      </div>
    </aside>
  );
}

function StepRow({
  href,
  index,
  title,
  hint,
  state,
  active,
}: {
  href: string;
  index: number;
  title: string;
  hint: string;
  state: StepState;
  active: boolean;
}) {
  const marker =
    state === "done" ? (
      <span className="grid size-5 place-items-center rounded-full bg-ink text-white">
        <Check className="size-3" strokeWidth={3} />
      </span>
    ) : state === "locked" ? (
      <span className="grid size-5 place-items-center text-faint">
        <Lock className="size-3" strokeWidth={2} />
      </span>
    ) : (
      <span
        className={`grid size-5 place-items-center rounded-full text-[11px] font-medium tabular-nums ${
          active ? "bg-white text-ink shadow-[0_0_0_1px_#171717]" : "text-muted shadow-border"
        }`}
      >
        {index}
      </span>
    );

  const body = (
    <div
      className={`flex items-center gap-3 rounded-md px-2 py-1.5 transition-colors ${
        active ? "bg-hover" : state === "locked" ? "" : "hover:bg-hover"
      }`}
    >
      {marker}
      <div className="min-w-0">
        <p
          className={`text-[14px] leading-5 ${active ? "font-medium" : ""} ${state === "locked" ? "text-faint" : "text-ink"}`}
        >
          {title}
        </p>
        <p className={`truncate text-[12px] leading-4 ${state === "locked" ? "text-faint/70" : "text-muted"}`}>
          {hint}
        </p>
      </div>
    </div>
  );

  if (state === "locked") {
    return (
      <div aria-disabled className="cursor-not-allowed" title="Finish the steps above first">
        {body}
      </div>
    );
  }
  return (
    <Link href={href} aria-current={active ? "step" : undefined}>
      {body}
    </Link>
  );
}
