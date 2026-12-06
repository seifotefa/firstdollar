"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, RotateCcw } from "lucide-react";
import { STEPS, stepState, type StepState } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { DemoTools } from "@/components/demo/DemoTools";
import { Logo } from "./Logo";

const two = (n: number) => String(n).padStart(2, "0");

export function Sidebar() {
  const pathname = usePathname();
  const { completed, demo, profile, reset, ready } = useProfile();
  const doneCount = ready ? completed.length : 0;

  return (
    <aside className="hidden h-dvh w-[272px] shrink-0 flex-col border-r border-line bg-sidebar md:flex">
      <div className="flex items-end justify-between px-5 pt-6 pb-5">
        <Link href="/about" aria-label="First Dollar">
          <Logo height={40} />
        </Link>
        <span className="eyebrow pb-0.5">First Dollar</span>
      </div>

      <div className="px-5 pb-5">
        <div className="flex items-baseline justify-between">
          <span className="eyebrow">Your path</span>
          <span className="font-mono text-[12px] text-ink tabular-nums">
            {two(doneCount)}/{two(STEPS.length)}
          </span>
        </div>
        <div className="mt-2.5 flex gap-[3px]">
          {STEPS.map((s, i) => (
            <span
              key={s.id}
              className={`h-1.5 flex-1 transition-colors duration-300 ${i < doneCount ? "bg-ink" : "bg-line"}`}
            />
          ))}
        </div>
      </div>

      <nav className="px-3">
        <ol className="space-y-1">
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

      <div className="mt-auto space-y-2 p-3">
        <DemoTools />
        <ProfileRow active={pathname === "/profile"} name={ready ? (profile.creator?.name ?? "") : ""} />
        {ready && demo && (
          <div className="cut-sm bg-ink p-3.5 text-[12px] leading-relaxed text-white/70">
            <span className="eyebrow mb-1 block text-white">Demo persona</span>
            {profile.creator?.name ?? "This creator"} is fictional. Numbers are anchored to Stan&apos;s creator tier
            data.
          </div>
        )}
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            if (!window.confirm("Start over? This clears your answers and the conversation with FirstDollar.")) return;
            reset();
            try {
              // The voice conversation (ai/voice) keeps its own state; clear it too.
              localStorage.removeItem("firstdollar:voice:v1");
            } catch {
              /* storage blocked: nothing to clear */
            }
            window.location.assign("/about");
          }}
          className="eyebrow flex h-9 w-full items-center gap-2 px-2 transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="size-3.5" strokeWidth={2} />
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
  const locked = state === "locked";
  const body = (
    <div
      className={`group flex items-center gap-3 px-3 py-2.5 transition-colors ${
        active ? "cut-sm bg-ink text-white" : locked ? "text-faint" : "hover:bg-hover"
      }`}
    >
      <span
        className={`w-6 shrink-0 font-mono text-[12px] font-medium tabular-nums ${
          active ? "text-white/60" : locked ? "text-faint" : "text-muted"
        }`}
      >
        {state === "done" && !active ? <Check className="size-3.5 text-ink" strokeWidth={3} /> : two(index)}
      </span>
      <div className="min-w-0">
        <p className={`text-[14px] leading-5 font-semibold ${active ? "" : locked ? "" : "text-ink"}`}>{title}</p>
        <p className={`truncate text-[12px] leading-4 ${active ? "text-white/60" : locked ? "" : "text-muted"}`}>
          {hint}
        </p>
      </div>
    </div>
  );

  if (locked) {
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

/** Not a step: the creator's profile, open any time. */
function ProfileRow({ active, name }: { active: boolean; name: string }) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return (
    <Link
      href="/profile"
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${active ? "cut-sm bg-ink text-white" : "hover:bg-hover"}`}
    >
      <span className={`cut-xs grid size-7 shrink-0 place-items-center text-[12px] font-bold ${active ? "bg-white text-ink" : "bg-ink text-white"}`}>
        {(first[0] ?? "?").toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14px] leading-5 font-semibold">{first ? `${first}'s profile` : "Your profile"}</span>
        <span className={`block truncate text-[12px] leading-4 ${active ? "text-white/60" : "text-muted"}`}>Facts, accounts, résumé</span>
      </span>
    </Link>
  );
}
