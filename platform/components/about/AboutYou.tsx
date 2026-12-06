"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { Composer } from "@/components/chat/Composer";
import { Message, Typing } from "@/components/chat/Message";
import marcus from "@/lib/demo/marcus.profile.json";
import seif from "@/lib/demo/seif.profile.json";
import { INTRO, OUTRO, QUESTIONS, choiceLabel, demoAnswers } from "@/lib/onboarding/interview";
import { nextStep } from "@/lib/pathway";
import { useProfile, type ChatMessage } from "@/lib/profile/store";
import type { ModelProfile } from "@/lib/profile/types";

const DEMO = marcus as ModelProfile;
const DEMO_RESUME = "marcus-reid-resume.pdf";
const TYPE_MS = 11;

let seq = 0;
const msg = (role: ChatMessage["role"], content: string, attachments?: string[]): ChatMessage => ({
  id: `${Date.now().toString(36)}-${(seq++).toString(36)}`,
  role,
  content,
  attachments,
});

export function AboutYou() {
  const router = useRouter();
  const { ready, chat, setChat, profile, patchProfile, replaceProfile, completeStep } = useProfile();
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [demo, setDemo] = useState(false);
  // The scripted persona is for the pitch only: open /about?demo to show the button.
  const [demoAllowed, setDemoAllowed] = useState(false);
  useEffect(() => setDemoAllowed(new URLSearchParams(window.location.search).has("demo")), []);

  // Timers read the latest state through refs, not stale closures.
  const chatRef = useRef(chat);
  const profileRef = useRef(profile);
  chatRef.current = chat;
  profileRef.current = profile;

  const answered = chat.filter((m) => m.role === "user").length;
  const current = QUESTIONS[answered];
  const done = answered >= QUESTIONS.length;
  const waitingForUser = ready && !typing && !done && chat.at(-1)?.role === "assistant";

  const say = useCallback(
    (base: ChatMessage[], content: string, delay = 700) => {
      setTyping(true);
      const t = setTimeout(() => {
        setChat([...base, msg("assistant", content)]);
        setTyping(false);
      }, delay);
      return () => clearTimeout(t);
    },
    [setChat],
  );

  // Open the conversation.
  useEffect(() => {
    if (!ready || chat.length > 0) return;
    setTyping(true);
    const t = setTimeout(() => {
      setChat([msg("assistant", INTRO), msg("assistant", QUESTIONS[0].ask)]);
      setTyping(false);
    }, 500);
    return () => clearTimeout(t);
  }, [ready, chat.length, setChat]);

  const send = useCallback(
    (value: string) => {
      const index = chatRef.current.filter((m) => m.role === "user").length;
      const q = QUESTIONS[index];
      if (!q || !value.trim()) return;

      const shown = q.choices ? choiceLabel(q, value) : value.trim();
      const next = [...chatRef.current, msg("user", shown, attachment ? [attachment] : undefined)];
      setChat(next);
      patchProfile(q.apply(value, profileRef.current));
      setDraft("");
      setAttachment(null);

      const following = QUESTIONS[index + 1];
      const reply = following ? [following.ack, following.ask].filter(Boolean).join("\n\n") : OUTRO;
      say(next, reply, 600 + Math.min(shown.length * 3, 500));
    },
    [attachment, patchProfile, say, setChat],
  );

  // Demo: type the persona's answers into the composer and send them.
  useEffect(() => {
    if (!demo || !waitingForUser || !current) return;
    const answer = demoAnswers(DEMO)[answered];
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (current.choices) {
      timers.push(setTimeout(() => send(answer), 900));
    } else {
      if (answered === 0) setAttachment(DEMO_RESUME);
      const start = 450;
      for (let i = 1; i <= answer.length; i++) {
        timers.push(setTimeout(() => setDraft(answer.slice(0, i)), start + i * TYPE_MS));
      }
      timers.push(setTimeout(() => send(answer), start + answer.length * TYPE_MS + 350));
    }
    return () => timers.forEach(clearTimeout);
  }, [demo, waitingForUser, current, answered, send]);

  useEffect(() => {
    if (done) setDemo(false);
  }, [done]);

  // Keep the newest message in view.
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, typing, done]);

  function playDemo() {
    replaceProfile(structuredClone(DEMO), true);
    setDraft("");
    setAttachment(null);
    setChat([]);
    setDemo(true);
  }

  /** Seif's real profile (public sources). Keeps any form, build and launch plan already here. */
  function loadSeif() {
    const keep = { ask: profile.ask, build: profile.build, launch: profile.launch };
    replaceProfile({ ...(structuredClone(seif) as ModelProfile), ...keep, model_run: null }, false);
    completeStep("about");
  }

  function next() {
    completeStep("about");
    router.push(nextStep("about")!.href);
  }

  const total = QUESTIONS.length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="About you"
        actions={
          demoAllowed && (
            <>
              <button type="button" onClick={loadSeif} className="btn btn-secondary btn-sm">
                Load Seif
              </button>
              <button type="button" onClick={playDemo} disabled={demo} className="btn btn-secondary btn-sm">
                <Play className="size-3" strokeWidth={2} fill="currentColor" />
                {demo ? "Playing demo…" : "Play demo as Marcus"}
              </button>
            </>
          )
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[680px] space-y-6 px-6 pt-10 pb-44">
          {chat.map((m) => (
            <Message key={m.id} message={m} />
          ))}
          {typing && <Typing />}

          {done && !typing && (
            <div className="space-y-5">
              <Summary profile={profile} />
              <button type="button" onClick={next} className="btn btn-primary">
                Continue to your people
              </button>
            </div>
          )}
          <div ref={bottom} />
        </div>
      </div>

      {!done && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-white from-60% to-transparent pt-10">
          <div className="pointer-events-auto mx-auto w-full max-w-[680px] px-6 pb-5">
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={send}
              choices={waitingForUser ? current?.choices : undefined}
              placeholder={current?.placeholder}
              disabled={!waitingForUser || demo}
              attachment={attachment}
              onAttach={setAttachment}
            />
            <p className="mt-2.5 text-center text-[12px] text-faint tabular-nums">
              Question {Math.min(answered + 1, total)} of {total}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function Summary({ profile }: { profile: ModelProfile }) {
  const rows = QUESTIONS.map((q) => {
    let value: string | undefined;
    if (q.id === "hours") value = q.show?.(String(profile.constraints?.hours_per_week ?? ""));
    else if (q.id === "calls") value = q.show?.(profile.constraints?.calls ? "yes" : "no");
    else value = profile.interview?.[q.id];
    return { label: q.label, value };
  }).filter((r) => r.value);

  return (
    <dl className="divide-y divide-line bg-white shadow-frame">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[150px_1fr] gap-4 px-4 py-3">
          <dt className="pt-px text-[13px] leading-6 text-muted">{r.label}</dt>
          <dd className="line-clamp-2 text-[14px] leading-6 text-ink">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
