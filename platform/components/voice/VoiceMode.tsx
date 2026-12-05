"use client";

/**
 * ChatGPT-style voice mode for FirstDollar: a calm dark overlay centred on the dollar orb.
 * Desktop: covers the step content (not a new page). Mobile: full screen.
 * Opens by morphing out of the composer's voice button and closes back into it (~250 ms).
 */
import { Keyboard, Mic, MicOff, Upload, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VoiceOnboardingState } from "@firstdollar/ai/voice/state";
import type { VoicePhase, useVoiceOnboarding } from "@firstdollar/ai/voice/useVoiceOnboarding";
import { VoiceOrb } from "./VoiceOrb";

type Voice = ReturnType<typeof useVoiceOnboarding>;

const STATUS: Record<VoicePhase, string> = {
  idle: "Tap to start",
  connecting: "Connecting…",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "FirstDollar is speaking",
  muted: "Paused · tap to resume",
  error: "Disconnected · tap to reconnect",
};

const MS = 250;

function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return desktop;
}

/** One line of what FirstDollar has learned, from the live card or the answers so far. */
function strip(s: VoiceOnboardingState): string {
  const c = s.card;
  if (c?.type === "pick") {
    const p = s.picks?.find((x) => x.rank === c.rank);
    if (p) return `Pick ${p.rank}: ${p.name} · first dollar in ~${Math.max(1, Math.round(p.timeToFirstDollarDays))} days`;
  }
  if (c?.type === "strength") return `Strongest factor: ${c.factor}`;
  if (c?.type === "reach") return `About ${c.viewsPerPost.toLocaleString()} people see each post`;
  const f = (p: string) => s.fields[p]?.value;
  const parts = [
    s.creatorName,
    s.answers.work?.summary?.split(/[,.]/)[0],
    f("constraints.hours_per_week") != null ? `${f("constraints.hours_per_week")} h a week` : null,
    f("constraints.calls") === false ? "No calls" : f("constraints.calls") === true ? "Open to calls" : null,
    s.audience.followers != null ? `${s.audience.followers.toLocaleString()} followers` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Your answers appear here as you talk";
}

export function VoiceMode({
  v,
  origin,
  onClose,
  onType,
}: {
  v: Voice;
  /** The voice button the orb grows out of (and shrinks back into). */
  origin: HTMLElement | null;
  /** End the session and return to the step (transcript stays in the chat). */
  onClose: () => void;
  /** Same conversation, continued as text. */
  onType: () => void;
}) {
  const desktop = useIsDesktop();
  const size = desktop ? 160 : 200;
  const [shown, setShown] = useState(false);
  const [transcript, setTranscript] = useState(false);
  const orbWrap = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const s = v.state;
  const last = s.transcript.at(-1);
  const p = v.progress;

  // Morph: start the orb at the voice button's position and size, then let it grow into place.
  const fromOrigin = () => {
    const el = orbWrap.current;
    if (!el || !origin) return "scale(0.3)";
    const a = origin.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + a.height / 2 - (b.top + b.height / 2);
    return `translate(${dx}px, ${dy}px) scale(${Math.max(0.12, a.width / b.width)})`;
  };

  useLayoutEffect(() => {
    const el = orbWrap.current;
    if (el) el.style.transform = fromOrigin();
    const id = requestAnimationFrame(() => {
      setShown(true);
      if (el) {
        el.style.transition = `transform ${MS}ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity ${MS}ms`;
        el.style.transform = "none";
      }
      dialog.current?.focus({ preventScroll: true }); // focus the dialog, not the orb: no ring on open
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Reverse the morph, then run `after` (end, or switch to text). */
  const leave = (after: () => void) => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    const el = orbWrap.current;
    if (el) el.style.transform = fromOrigin();
    setTimeout(after, MS);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave(onClose);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const tapOrb = () => {
    if (v.phase === "idle" || v.phase === "error") void v.start("voice");
    else v.tap();
  };

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Voice mode with FirstDollar"
      className={`fixed inset-0 z-50 flex flex-col bg-ink text-white outline-none transition-opacity sm:absolute ${shown ? "opacity-100" : "opacity-0"}`}
      style={{ transitionDuration: `${MS}ms` }}
    >
      {/* Top strip: progress and what FirstDollar has learned so far. */}
      <div className="mx-auto w-full max-w-[640px] px-6 pt-5">
        <div className="flex items-baseline justify-between gap-4">
          <p className="eyebrow shrink-0 whitespace-nowrap text-white/50">
            Step {p.stepNumber} of 5 · {p.percent}%
          </p>
          <p className="min-w-0 truncate text-[13px] text-white/70">{strip(s)}</p>
        </div>
        <div className="mt-2 h-0.5 bg-white/10">
          <div className="h-0.5 bg-white/70 transition-[width] duration-500" style={{ width: `${p.percent}%` }} />
        </div>
      </div>

      {/* Centre: orb, status, live caption. */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6">
        <div ref={orbWrap} style={{ willChange: "transform" }}>
          <VoiceOrb
            state={v.phase}
            size={size}
            inputLevel={() => v.levels().input}
            outputLevel={() => v.levels().output}
            onTap={tapOrb}
          />
        </div>
        <p className="mt-6 text-[15px] font-medium text-white/85" aria-live="polite">
          {STATUS[v.phase]}
        </p>
        <div className="mt-3 h-12 max-w-[520px] text-center">
          {last && (
            <p key={last.i} className="line-clamp-2 animate-rise text-[14px] leading-6 text-white/55">
              {last.role === "user" ? `You: ${last.text}` : last.text}
            </p>
          )}
        </div>

        {v.uploadKind && (
          <label className="mt-4 flex cursor-pointer items-center gap-2 bg-white/10 px-4 py-2.5 text-[13px] font-semibold hover:bg-white/15">
            <Upload className="size-4" strokeWidth={2} />
            {v.uploadKind === "insights_screenshots" ? "Choose screenshots" : "Choose your résumé (PDF)"}
            <input
              type="file"
              className="sr-only"
              multiple={v.uploadKind === "insights_screenshots"}
              accept={v.uploadKind === "insights_screenshots" ? "image/*" : "application/pdf,.pdf,.txt"}
              onChange={(e) => v.submitUpload(e.target.files)}
            />
          </label>
        )}
        {v.error && <p className="mt-3 text-[13px] text-white/60">{v.error}</p>}

        <button
          type="button"
          onClick={() => setTranscript((x) => !x)}
          className="eyebrow mt-6 text-white/45 hover:text-white"
          aria-expanded={transcript}
        >
          {transcript ? "Hide transcript" : "Show transcript"}
        </button>
        {transcript && (
          <ol className="mt-3 max-h-[34vh] w-full max-w-[560px] space-y-2.5 overflow-y-auto bg-white/5 px-4 py-3 text-[14px] leading-6">
            {s.transcript.map((t) => (
              <li key={t.i} className={t.role === "user" ? "text-white/55" : "text-white/85"}>
                {t.role === "user" ? <span className="eyebrow mr-2 text-white/40">You</span> : null}
                {t.text}
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Controls. */}
      <div className="flex items-center justify-center gap-6 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => v.setMuted(!v.isMuted)}
          aria-pressed={v.isMuted}
          aria-label={v.isMuted ? "Unmute microphone" : "Mute microphone"}
          title={v.isMuted ? "Unmute" : "Mute"}
          disabled={v.status !== "connected"}
          className={`grid size-14 place-items-center rounded-full transition-colors disabled:opacity-40 ${v.isMuted ? "bg-white text-ink" : "bg-white/10 hover:bg-white/15"}`}
        >
          {v.isMuted ? <MicOff className="size-5" strokeWidth={2} /> : <Mic className="size-5" strokeWidth={2} />}
        </button>
        <button
          type="button"
          onClick={() => leave(onType)}
          aria-label="Type instead"
          title="Type instead"
          className="grid size-14 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/15"
        >
          <Keyboard className="size-5" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => leave(onClose)}
          aria-label="End voice mode"
          title="End"
          className="grid size-14 place-items-center rounded-full bg-danger/25 text-[#ff9aa6] transition-colors hover:bg-danger/40"
        >
          <X className="size-5" strokeWidth={2.25} />
        </button>
      </div>
    </div>
  );
}
