"use client";

import { useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { DEMO_TOOLS_KEY, loadSeifDemo, saveSeifDemo } from "@/lib/demo/snapshot";

const DEV = process.env.NODE_ENV !== "production";

/**
 * Pitch controls in the sidebar, shown once /about?demo has been opened in this browser.
 * "Load Seif's demo" fills every step from the saved snapshot; "Save" (local dev only) writes it.
 */
export function DemoTools() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).has("demo")) localStorage.setItem(DEMO_TOOLS_KEY, "1");
      setOn(localStorage.getItem(DEMO_TOOLS_KEY) === "1");
    } catch {
      /* storage blocked: no demo tools */
    }
  }, []);

  if (!on) return null;

  async function load() {
    setBusy(true);
    setNote(await loadSeifDemo());
    setBusy(false);
  }

  async function save() {
    if (!window.confirm("Save this browser's journey as Seif's demo? It replaces the saved one.")) return;
    setBusy(true);
    setNote(await saveSeifDemo());
    setBusy(false);
  }

  return (
    <div className="space-y-1">
      <button type="button" onClick={load} disabled={busy} className="btn btn-secondary btn-sm w-full justify-center">
        <Upload className="size-3.5" strokeWidth={2} />
        Load Seif&apos;s demo
      </button>
      {DEV && (
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="eyebrow flex h-8 w-full items-center gap-2 px-2 transition-colors hover:text-ink disabled:opacity-40"
        >
          <Download className="size-3.5" strokeWidth={2} />
          Save as Seif&apos;s demo
        </button>
      )}
      {note && <p className="px-2 text-[12px] text-ink/60">{note}</p>}
    </div>
  );
}
