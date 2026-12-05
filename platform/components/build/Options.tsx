"use client";

import { useState } from "react";
import { Loader2, RefreshCw, Sparkles, X } from "lucide-react";

/**
 * "AI suggestion 1, 2, 3" plus "Write your own", for a title, subtitle or
 * heading. Opens from a small button; picking one replaces the text.
 */
export function Options({
  label,
  current,
  load,
  onPick,
  className = "",
}: {
  label: string;
  current: string;
  load: () => Promise<string[]>;
  onPick: (text: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [own, setOwn] = useState("");

  async function fetchOptions() {
    setBusy(true);
    setError(null);
    try {
      setOptions(await load());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pick(text: string) {
    if (!text.trim()) return;
    onPick(text.trim());
    setOpen(false);
    setOwn("");
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setOwn(current);
          if (!options.length) fetchOptions();
        }}
        className={`eyebrow inline-flex items-center gap-1.5 hover:text-ink ${className}`}
      >
        <Sparkles className="size-3" strokeWidth={2.5} /> {label}
      </button>
    );
  }

  return (
    <div className={`animate-rise bg-white shadow-frame ${className}`}>
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="eyebrow text-ink">{label}</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-faint hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <ol>
        {busy && (
          <li className="flex items-center gap-2 px-3 py-3 text-[13px] text-muted">
            <Loader2 className="size-3.5 animate-spin" strokeWidth={2.5} /> Thinking of options…
          </li>
        )}
        {!busy &&
          options.map((o, i) => (
            <li key={`${i}-${o}`} className="border-b border-line">
              <button type="button" onClick={() => pick(o)} className="group flex w-full items-baseline gap-3 px-3 py-2.5 text-left hover:bg-ink hover:text-white">
                <span className="eyebrow w-[92px] shrink-0 group-hover:text-white/60">AI suggestion {i + 1}</span>
                <span className="text-[14px] leading-5 font-semibold">{o}</span>
              </button>
            </li>
          ))}
        {error && <li className="px-3 py-2.5 text-[13px] text-danger">{error}</li>}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pick(own);
        }}
        className="flex items-center gap-2 px-3 py-2.5"
      >
        <span className="eyebrow w-[92px] shrink-0">Write your own</span>
        <input
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          aria-label="Write your own"
          className="h-8 min-w-0 flex-1 border-b border-line bg-transparent text-[14px] outline-none focus:border-ink focus-visible:outline-none"
        />
        <button type="submit" disabled={!own.trim()} className="btn btn-primary btn-sm">
          Use
        </button>
      </form>
      <div className="border-t border-line px-3 py-2">
        <button type="button" disabled={busy} onClick={fetchOptions} className="eyebrow inline-flex items-center gap-1.5 hover:text-ink disabled:opacity-40">
          <RefreshCw className="size-3" strokeWidth={2.5} /> More ideas
        </button>
      </div>
    </div>
  );
}
