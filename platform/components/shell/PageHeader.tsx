import type { ReactNode } from "react";
import { STEPS } from "@/lib/pathway";

/** Top bar: step number and title on the left, actions on the right. */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  const index = STEPS.findIndex((s) => s.title === title);
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-6">
      <div className="eyebrow flex items-center gap-2.5">
        {index >= 0 && <span className="text-ink">Step {String(index + 1).padStart(2, "0")}</span>}
        {index >= 0 && <span className="h-px w-5 bg-line-strong" />}
        <span>{title}</span>
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </header>
  );
}
