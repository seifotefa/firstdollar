import type { ReactNode } from "react";

/** Vercel-style top bar: slash breadcrumb on the left, actions on the right. */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-6">
      <div className="flex items-center gap-2 text-[14px]">
        <span className="text-muted">First Dollar</span>
        <span className="text-line-strong">/</span>
        <span className="font-medium">{title}</span>
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </header>
  );
}
