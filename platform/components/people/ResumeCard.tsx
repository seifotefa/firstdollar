"use client";

import { useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import { useProfile } from "@/lib/profile/store";

/** Résumé upload: reads the text so the AI step can build the track record from it. */
export function ResumeCard() {
  const { profile, patchProfile } = useProfile();
  const resume = profile.resume;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/resume", { method: "POST", body: form });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "We couldn't read that file.");
      patchProfile({ resume: { ...body, uploaded_at: new Date().toISOString() } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't read that file.");
    } finally {
      setBusy(false);
    }
  }

  if (resume) {
    const words = resume.text.split(/\s+/).filter(Boolean).length;
    return (
      <div className="frame animate-rise">
        <div className="frame-inner flex items-start gap-4 px-5 py-4">
          <span className="cut-xs grid size-10 shrink-0 place-items-center bg-ink text-white">
            <FileText className="size-4" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold">{resume.file_name}</p>
            <p className="eyebrow mt-0.5">
              {resume.pages} {resume.pages === 1 ? "page" : "pages"} · {words.toLocaleString()} words read
            </p>
            <p className="mt-3 line-clamp-2 font-mono text-[12px] leading-5 text-muted">{resume.text.slice(0, 280)}</p>
          </div>
          <button
            type="button"
            aria-label="Remove résumé"
            title="Remove"
            onClick={() => patchProfile({ resume: null })}
            className="-mt-1 -mr-1 grid size-8 place-items-center text-muted transition-colors hover:bg-ink hover:text-white"
          >
            <X className="size-4" strokeWidth={2.25} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files[0]);
        }}
        className={`flex w-full items-center gap-4 border-[1.5px] border-dashed px-5 py-5 text-left transition-colors ${
          dragging ? "border-ink bg-hover" : "border-line-strong/30 hover:border-ink hover:bg-sidebar"
        } disabled:cursor-wait`}
      >
        <span className="cut-xs grid size-10 shrink-0 place-items-center bg-hover text-ink">
          <Upload className="size-4" strokeWidth={2.25} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">{busy ? "Reading your résumé…" : "Upload your résumé"}</span>
          <span className="mt-0.5 block text-[13px] text-muted">PDF or .txt, up to 5 MB. Drop it here or click.</span>
        </span>
        {busy && (
          <span className="relative h-[3px] w-16 overflow-hidden bg-line">
            <span className="absolute inset-y-0 w-2/5 animate-scan bg-ink" />
          </span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept=".pdf,.txt,.md,application/pdf,text/plain"
        className="hidden"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-2 text-[13px] font-medium text-danger">{error}</p>}
    </div>
  );
}
