"use client";

/**
 * Step 1: chat with FirstDollar (ElevenLabs agent from ai/voice) in the platform's design.
 * Typed, it reads like Typeform: one question on screen at a time, answer and press Enter. Tap the
 * waveform for voice mode (the dollar-coin overlay). Both are the same conversation; the full
 * transcript is one click away.
 */
import { ConversationProvider } from "@elevenlabs/react";
import { ArrowRight, AudioLines, Check, Copy, CornerDownLeft, FileText, Paperclip, Upload } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { greeting } from "@firstdollar/ai/voice/prompt";
import { STEP_TITLES, type VoiceOnboardingState } from "@firstdollar/ai/voice/state";
import { type VoiceOnboardingOptions, useVoiceOnboarding } from "@firstdollar/ai/voice/useVoiceOnboarding";
import { Message, Typing } from "@/components/chat/Message";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoiceMode } from "@/components/voice/VoiceMode";
import { money, pct } from "@/lib/model/format";
import type { ChatMessage } from "@/lib/profile/store";

/** onType opens the platform's step-by-step form interview (AboutYou). */
type Props = VoiceOnboardingOptions & { onType: () => void };
type Voice = ReturnType<typeof useVoiceOnboarding>;

const MIC_OK = "firstdollar:mic-explained";

export function VoiceChat(props: Props) {
  return (
    <ConversationProvider>
      <Conversation {...props} />
    </ConversationProvider>
  );
}

function Conversation({ onType, ...opts }: Props) {
  const v = useVoiceOnboarding(opts);
  const s = v.state;
  const [draft, setDraft] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [askMic, setAskMic] = useState(false);
  const voiceButton = useRef<HTMLButtonElement | null>(null);
  const [showLog, setShowLog] = useState(false);

  const messages: ChatMessage[] = s.transcript.map((t) => ({
    id: `t${t.i}`,
    role: t.role === "agent" ? "assistant" : "user",
    content: t.text,
  }));
  // The question on screen: everything FirstDollar said since the last answer (or the opening line).
  const lastUser = s.transcript.map((t) => t.role).lastIndexOf("user");
  const asked = s.transcript
    .slice(lastUser + 1)
    .filter((t) => t.role === "agent" && t.text.trim())
    .map((t) => t.text.trim());
  const question = asked.length ? asked.join(" ") : !s.transcript.length ? greeting(s.creatorName) : null;
  const waiting = !question && !v.error;
  const number = s.transcript.filter((t) => t.role === "user").length + 1;

  // Mic denied: the hook falls back to text, so leave voice mode.
  useEffect(() => {
    if (voiceOpen && v.notice) setVoiceOpen(false);
  }, [voiceOpen, v.notice]);

  const openVoice = () => {
    setAskMic(false);
    setVoiceOpen(true);
    if (v.status === "connected" && s.mode === "voice") return;
    if (v.status === "connected" || v.status === "connecting") void v.switchMode("voice");
    else void v.start("voice");
  };

  const onVoice = (button: HTMLButtonElement) => {
    voiceButton.current = button;
    let explained = false;
    try {
      explained = localStorage.getItem(MIC_OK) === "1";
    } catch {
      explained = false;
    }
    if (explained) openVoice();
    else setAskMic(true);
  };

  const allowMic = () => {
    try {
      localStorage.setItem(MIC_OK, "1");
    } catch {
      /* fine: we'll explain again next time */
    }
    openVoice();
  };

  const send = (text: string) => {
    v.sendText(text);
    setDraft("");
  };

  return (
    <div className="relative flex h-full flex-col">
      <PageHeader
        title="About you"
        beforeNext={() => {
          if (v.status !== "disconnected") v.stop();
        }}
        actions={
          <button type="button" onClick={onType} className="btn btn-secondary btn-sm">
            <FileText className="size-3.5" strokeWidth={2} /> Use the form
          </button>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[680px] flex-col px-6 pt-8 pb-10">
          <ProgressLine v={v} />

          <div className="flex flex-1 flex-col justify-center py-12">
            {askMic && (
              <div className="mb-8 flex animate-rise flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 shadow-frame">
                <p className="text-[13px] leading-5 text-ink">
                  FirstDollar needs your microphone to hear you. Your voice is processed by ElevenLabs.
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={allowMic} className="btn btn-primary btn-sm">
                    Continue
                  </button>
                  <button type="button" onClick={() => setAskMic(false)} className="btn btn-secondary btn-sm">
                    Not now
                  </button>
                </div>
              </div>
            )}

            <div key={question ?? `wait-${number}`} className="animate-rise">
              <p className="eyebrow flex items-center gap-2">
                <span className="text-ink">{number}</span>
                <ArrowRight className="size-3" strokeWidth={2.5} />
                FirstDollar
              </p>
              {question ? (
                <h2 className="mt-4 text-[26px] leading-[1.3] font-semibold tracking-[-0.02em] text-ink sm:text-[32px]">
                  {question}
                </h2>
              ) : (
                <div className="mt-5">{waiting && <Typing />}</div>
              )}
            </div>

            {v.uploadKind && !voiceOpen && (
              <div className="mt-8">
                <UploadBox kind={v.uploadKind} onFiles={v.submitUpload} />
              </div>
            )}
            {s.card && s.card.type !== "upload" && s.card.type !== "progress" && (
              <div className="mt-8">
                <Card s={s} />
              </div>
            )}

            <Answer
              key={number}
              value={draft}
              onChange={setDraft}
              onSend={send}
              onVoice={onVoice}
              onAttach={v.uploadKind ? undefined : v.attachDocument}
              disabled={waiting}
            />
            {(v.notice || v.error) && !voiceOpen && (
              <p className={`mt-3 text-[13px] ${v.error ? "text-danger" : "text-muted"}`}>{v.error ?? v.notice}</p>
            )}
          </div>

          {messages.length > 0 && (
            <div>
              <button type="button" onClick={() => setShowLog((x) => !x)} className="eyebrow hover:text-ink" aria-expanded={showLog}>
                {showLog ? "Hide the conversation" : `See the conversation · ${messages.length}`}
              </button>
              {showLog && (
                <div className="mt-5 space-y-6 border-t border-line pt-6">
                  {messages.map((m) => (
                    <Message key={m.id} message={m} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {voiceOpen && (
        <VoiceMode
          v={v}
          origin={voiceButton.current}
          onClose={() => {
            v.stop();
            setVoiceOpen(false);
          }}
          onType={() => {
            setVoiceOpen(false);
            void v.switchMode("text");
          }}
        />
      )}
    </div>
  );
}

/** Typeform-style answer: a big field, Enter to send (Shift+Enter for a new line), or talk instead. */
function Answer({
  value,
  onChange,
  onSend,
  onVoice,
  onAttach,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: (text: string) => void;
  onVoice: (button: HTMLButtonElement) => void;
  /** Résumé or LinkedIn PDF, any time; hidden while FirstDollar's own upload box is open. */
  onAttach?: (files: FileList | null) => void;
  disabled: boolean;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  useEffect(() => {
    if (!disabled) field.current?.focus({ preventScroll: true });
  }, [disabled]);
  const send = () => {
    if (value.trim() && !disabled) onSend(value);
  };

  return (
    <form
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        ref={field}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        placeholder="Type your answer here…"
        aria-label="Your answer"
        className="block max-h-[40vh] w-full resize-none border-b-2 border-line bg-transparent pb-2 text-[20px] leading-8 text-ink outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none sm:text-[22px]"
      />
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={disabled || !value.trim()} className="btn btn-primary btn-sm">
          OK <Check className="size-3.5" strokeWidth={2.5} />
        </button>
        <span className="hidden items-center gap-1 text-[12px] text-muted sm:inline-flex">
          press <strong className="font-semibold text-ink">Enter</strong> <CornerDownLeft className="size-3" />
        </span>
        {onAttach && (
          <label
            title="Attach your résumé or LinkedIn PDF"
            className="inline-flex h-9 cursor-pointer items-center gap-2 px-3 text-[13px] font-semibold text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <Paperclip className="size-[16px]" strokeWidth={2} /> Résumé or LinkedIn PDF
            <input
              type="file"
              className="sr-only"
              accept="application/pdf,.pdf,.txt"
              onChange={(e) => {
                onAttach(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        <button
          type="button"
          onClick={(e) => onVoice(e.currentTarget)}
          aria-label="Talk to FirstDollar"
          title="Talk instead"
          className="ml-auto inline-flex h-9 items-center gap-2 px-3 text-[13px] font-semibold text-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <AudioLines className="size-[18px]" strokeWidth={2} /> Talk instead
        </button>
      </div>
    </form>
  );
}

function ProgressLine({ v }: { v: Voice }) {
  const p = v.progress;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">
          Step {p.stepNumber} of 5 · {STEP_TITLES[p.step]}
        </p>
        <p className="font-mono text-[12px] text-muted tabular-nums">{p.percent}%</p>
      </div>
      <div className="mt-2 h-1 bg-line">
        <div className="h-1 bg-ink transition-[width] duration-500" style={{ width: `${p.percent}%` }} />
      </div>
    </div>
  );
}

// ---------- live cards ----------

function UploadBox({ kind, onFiles }: { kind: string; onFiles: (f: FileList | null) => void }) {
  const screenshots = kind === "insights_screenshots";
  return (
    <div className="animate-rise bg-white px-5 py-5 shadow-frame">
      <p className="eyebrow">{screenshots ? "Instagram Insights screenshots" : kind === "resume" ? "Your résumé" : "Your LinkedIn PDF"}</p>
      <label className="mt-3 flex cursor-pointer flex-col items-center gap-2 border border-dashed border-line-strong px-4 py-7 text-center hover:bg-hover">
        <Upload className="size-5" strokeWidth={2} />
        <span className="text-[14px] font-semibold">{screenshots ? "Choose screenshots" : "Choose a PDF"}</span>
        <span className="text-[12px] text-muted">{screenshots ? "Countries, ages, gender. Up to 6 images." : "PDF, up to 5 MB."}</span>
        <input
          type="file"
          className="sr-only"
          multiple={screenshots}
          accept={screenshots ? "image/*" : "application/pdf,.pdf,.txt"}
          onChange={(e) => onFiles(e.target.files)}
        />
      </label>
      <button type="button" onClick={() => onFiles(null)} className="eyebrow mt-3 hover:text-ink">
        Skip
      </button>
    </div>
  );
}

function Rows({ title, rows }: { title: string; rows: [string, string | undefined][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <div className="animate-rise">
      <p className="eyebrow mb-3">{title}</p>
      <dl className="divide-y divide-line bg-white shadow-frame">
        {shown.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[130px_1fr] gap-4 px-4 py-3">
            <dt className="pt-px text-[13px] leading-6 text-muted">{label}</dt>
            <dd className="line-clamp-2 text-[14px] leading-6 text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="animate-rise bg-white px-5 py-5 shadow-frame">
      <p className="eyebrow">Share with your people</p>
      <div className="mt-4 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate bg-hover px-3 py-2.5 font-mono text-[13px]">{link}</code>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}
          className="btn btn-secondary btn-sm h-10"
        >
          {copied ? <Check className="size-3.5" strokeWidth={2.5} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function Card({ s }: { s: VoiceOnboardingState }) {
  const c = s.card!;
  const a = (k: keyof VoiceOnboardingState["answers"]) => s.answers[k]?.summary;
  const f = (p: string) => {
    const v = s.fields[p]?.value;
    if (v == null) return undefined;
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  };

  switch (c.type) {
    case "profile":
      return (
        <Rows
          title="What FirstDollar knows so far"
          rows={[
            ["Name", s.creatorName ?? undefined],
            ["Story", a("life_story")],
            ["Work", a("work")],
            ["Good at", a("skills")],
            ["Proof", a("credibility")],
            ["People ask for", a("what_people_ask_me")],
            ["Hours a week", f("constraints.hours_per_week")],
            ["1:1 calls", f("constraints.calls")],
            ["Followers", s.audience.followers != null ? s.audience.followers.toLocaleString() : f("audience.followers")],
            ["Can message", f("warm_network.reachable_contacts")],
          ]}
        />
      );
    case "strength":
      return (
        <div className="cut animate-rise bg-ink px-6 pt-5 pb-6 text-white">
          <p className="eyebrow text-white/50">Your strongest factor</p>
          <p className="display mt-2 text-[30px] leading-none capitalize">{c.factor}</p>
          <p className="mt-4 text-[15px] leading-7 text-white/80">“{c.quote}”</p>
        </div>
      );
    case "reach":
      return (
        <div className="animate-rise bg-white px-5 py-5 shadow-frame">
          <p className="eyebrow">Your reach</p>
          <p className="display mt-2 text-[40px] leading-none tabular-nums">{c.viewsPerPost.toLocaleString()}</p>
          <p className="mt-2 text-[14px] text-muted">people see a typical post</p>
        </div>
      );
    case "pick": {
      const p = s.picks?.find((x) => x.rank === c.rank);
      if (!p) return null;
      return (
        <div className="animate-rise bg-white px-5 py-5 shadow-frame">
          <p className="eyebrow">Pick {p.rank} of 3</p>
          <p className="display mt-2 text-[26px] leading-tight">{p.name}</p>
          <p className="mt-2 text-[15px] font-semibold">
            First dollar in about {Math.max(1, Math.round(p.timeToFirstDollarDays))} days · {pct(p.pFirstSale)} chance of a sale · {money(p.price)}
          </p>
          {p.note && <p className="mt-1 text-[13px] text-muted">Note: {p.note}</p>}
          <p className="mt-3 text-[14px] leading-6 text-muted">{p.why[0]}</p>
        </div>
      );
    }
    case "questionnaire":
      return <CopyLink link={c.link} />;
    case "outline":
      return (
        <Rows
          title={s.chosen?.name ?? "Your product"}
          rows={[
            ["For", f("build.audience")],
            ["Key ideas", f("build.key_ideas")],
            ["Best story", f("build.best_story")],
          ]}
        />
      );
    case "launch":
      return (
        <Rows
          title="Launch week"
          rows={[
            ["Starts", f("launch.start_day")],
            ["Platforms", f("launch.platforms")],
            ["Message first", f("launch.warm_contacts")],
          ]}
        />
      );
    default:
      return null;
  }
}
