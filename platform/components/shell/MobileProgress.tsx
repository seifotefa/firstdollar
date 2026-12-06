"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STEPS } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { Logo } from "./Logo";

/** Small screens: the sidebar folds into one line of progress. */
export function MobileProgress() {
  const pathname = usePathname();
  const { completed, ready, profile } = useProfile();
  const onProfile = pathname === "/profile";
  const index = Math.max(
    0,
    STEPS.findIndex((s) => s.href === pathname),
  );
  const doneCount = ready ? completed.length : 0;

  return (
    <div className="border-b border-line bg-sidebar px-4 py-3 md:hidden">
      <div className="flex items-center justify-between gap-3">
        <Logo height={24} />
        <span className="flex items-center gap-3">
          <span className="eyebrow text-ink">{onProfile ? "Your profile" : `${String(index + 1).padStart(2, "0")} · ${STEPS[index].title}`}</span>
          <Link
            href={onProfile ? (STEPS.find((s) => !completed.includes(s.id))?.href ?? "/about") : "/profile"}
            aria-label={onProfile ? "Back to your path" : "Your profile"}
            className="cut-xs grid size-7 place-items-center bg-ink text-[12px] font-bold text-white"
          >
            {onProfile ? "←" : ((ready && profile.creator?.name?.trim()[0]) || "?").toUpperCase()}
          </Link>
        </span>
      </div>
      <div className="mt-3 flex gap-[3px]">
        {STEPS.map((s, i) => (
          <span key={s.id} className={`h-1 flex-1 ${i < doneCount ? "bg-ink" : "bg-line"}`} />
        ))}
      </div>
    </div>
  );
}
