"use client";

import { usePathname } from "next/navigation";
import { STEPS } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { Logo } from "./Logo";

/** Small screens: the sidebar folds into one line of progress. */
export function MobileProgress() {
  const pathname = usePathname();
  const { completed, ready } = useProfile();
  const index = Math.max(
    0,
    STEPS.findIndex((s) => s.href === pathname),
  );
  const doneCount = ready ? completed.length : 0;

  return (
    <div className="border-b border-line bg-sidebar px-4 py-3 md:hidden">
      <div className="flex items-center gap-2.5">
        <Logo size={20} />
        <span className="text-[14px] font-medium">
          Step {index + 1} of {STEPS.length}: {STEPS[index].title}
        </span>
      </div>
      <div className="mt-2.5 flex gap-1">
        {STEPS.map((s, i) => (
          <span key={s.id} className={`h-1 flex-1 rounded-full ${i < doneCount ? "bg-ink" : "bg-line"}`} />
        ))}
      </div>
    </div>
  );
}
