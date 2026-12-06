"use client";
// React hook for the FirstDollar voice agent. Must be used inside <ConversationProvider> from
// @elevenlabs/react (VoiceOnboarding renders one). SDK calls verified against @elevenlabs/react 1.23.1:
// useConversation, startSession({ signedUrl, textOnly, dynamicVariables, overrides, clientTools }),
// endSession, sendUserMessage, sendContextualUpdate, onMessage({ message, role: "user" | "agent" }).
import { useConversation } from "@elevenlabs/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type UploadKind,
  type VoiceOnboardingState,
  type VoiceStep,
  addTurn,
  newVoiceState,
  progress,
  resumeLine,
  sessionContext,
} from "./state";
import { greeting } from "./prompt";
import { type UploadFile, type VoiceActions, type VoiceRoutes, createVoiceTools } from "./tools";

const STORAGE_KEY = "firstdollar:voice:v1";

/** What the voice UI should show: drives the orb and the status line. */
export type VoicePhase = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "muted" | "error";

export type VoiceOnboardingOptions = {
  /** Server routes. Defaults: GET /api/voice/signed-url, POST /api/voice/state, plus the tool routes in tools.ts. */
  signedUrlRoute?: string;
  stateRoute?: string;
  routes?: Partial<VoiceRoutes>;
  /** Resume a server-saved session (e.g. from a ?session= link). */
  sessionId?: string;
  onStep?: (step: VoiceStep) => void;
  onHandoff?: (target: "editor" | "launch_plan", state: VoiceOnboardingState) => void;
  /** Called on every state change, so the host app can mirror answers into its own profile store. */
  onState?: (state: VoiceOnboardingState) => void;
  /** Host-app actions the tools use instead of their default routes (see VoiceActions). */
  actions?: VoiceActions;
};

async function postJson(url: string, body: unknown): Promise<any> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  } catch (err) {
    return { error: (err as Error).message };
  }
}

async function fileToUpload(f: File): Promise<UploadFile> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: f.name, mime: f.type || "application/octet-stream", bytesBase64: btoa(bin) };
}

function loadLocal(): VoiceOnboardingState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as VoiceOnboardingState) : null;
  } catch {
    return null;
  }
}

function saveLocal(s: VoiceOnboardingState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // storage blocked: the server save still runs
  }
}

export function useVoiceOnboarding(opts: VoiceOnboardingOptions = {}) {
  const signedUrlRoute = opts.signedUrlRoute ?? "/api/voice/signed-url";
  const stateRoute = opts.stateRoute ?? "/api/voice/state";
  const [state, setStateRaw] = useState<VoiceOnboardingState>(() => newVoiceState(crypto.randomUUID(), new Date().toISOString()));
  const ref = useRef(state);
  const [ready, setReady] = useState(false);
  const [uploadKind, setUploadKind] = useState<UploadKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const uploadResolve = useRef<((files: UploadFile[] | null) => void) | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTyped = useRef<{ text: string; at: number } | null>(null);
  const pendingText = useRef<string | null>(null);
  // Opening line already on screen (a typed answer started the session): don't show it twice.
  const silentOpening = useRef<string | null>(null);
  const [starting, setStarting] = useState(false); // asking for the mic / fetching the signed URL
  const startToken = useRef(0); // only the latest start() may open a session
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const set = useCallback(
    (s: VoiceOnboardingState) => {
      ref.current = s;
      setStateRaw(s);
      saveLocal(s);
      optsRef.current.onState?.(s);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void postJson(stateRoute, { state: ref.current }), 1500);
    },
    [stateRoute],
  );

  // Resume: server session if given, else this browser's last session.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let restored: VoiceOnboardingState | null = null;
      if (opts.sessionId) {
        const r = await fetch(`${stateRoute}?sessionId=${encodeURIComponent(opts.sessionId)}`).then((x) => x.json()).catch(() => null);
        restored = r?.state ?? null;
      }
      restored ??= loadLocal();
      if (!cancelled && restored?.version === 1) {
        ref.current = restored;
        setStateRaw(restored);
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [opts.sessionId, stateRoute]);

  const conversationRef = useRef<ReturnType<typeof useConversation> | null>(null);

  const tools = useMemo(
    () =>
      createVoiceTools({
        get: () => ref.current,
        set,
        post: postJson,
        // No session yet (e.g. a résumé attached before the first message): nothing to update.
        contextual: (text) => {
          const c = conversationRef.current;
          if (c?.status === "connected") c.sendContextualUpdate(text);
        },
        openUpload: (kind) =>
          new Promise<UploadFile[] | null>((resolve) => {
            uploadResolve.current = resolve;
            setUploadKind(kind);
          }),
        origin: typeof window !== "undefined" ? window.location.origin : "",
        routes: opts.routes,
        onStep: (step) => optsRef.current.onStep?.(step),
        onHandoff: (target, s) => optsRef.current.onHandoff?.(target, s),
        actions: {
          connectInstagram: (h) => optsRef.current.actions?.connectInstagram?.(h) ?? postJson("/api/audience/instagram", { handle: h, consent: true }),
          createQuestionnaire: optsRef.current.actions?.createQuestionnaire ? () => optsRef.current.actions!.createQuestionnaire!() : undefined,
          readDocument: optsRef.current.actions?.readDocument ? (k, f) => optsRef.current.actions!.readDocument!(k, f) : undefined,
          recommend: optsRef.current.actions?.recommend ? (st) => optsRef.current.actions!.recommend!(st) : undefined,
        },
      }),
    [set, opts.routes],
  );

  const conversation = useConversation({
    // No contextual update on connect: one sent before the first user turn stops the agent from
    // calling tools (reproduced live). Earlier answers travel in {{session_context}} instead.
    onConnect: () => {
      if (!pendingText.current) return;
      setTimeout(() => {
        const t = pendingText.current;
        const c = conversationRef.current;
        if (!t || c?.status !== "connected") return; // keep it for the next connect
        pendingText.current = null;
        c.sendUserMessage(t);
      }, 400);
    },
    onDisconnect: (d) => {
      console.info("[firstdollar] voice session ended", d);
      // Surface server-side rejections (bad config, quota) instead of a silent "Tap to start".
      const reason = "closeReason" in d ? d.closeReason : undefined;
      if (d.reason !== "user" && reason) setError(`FirstDollar disconnected: ${reason}`);
    },
    onMessage: ({ message, role }) => {
      const now = new Date().toISOString();
      if (role === "user") {
        // Typed messages are recorded when sent; skip the server echo of the same text.
        const typed = lastTyped.current;
        if (typed && typed.text === message.trim() && Date.now() - typed.at < 15_000) return;
        set(addTurn(ref.current, "user", message, now));
      } else {
        if (silentOpening.current && message.trim() === silentOpening.current) {
          silentOpening.current = null;
          return;
        }
        set(addTurn(ref.current, "agent", message, now));
        // The agent sometimes mentions the upload box without calling request_upload: open it anyway.
        if (!uploadResolve.current && /box on your screen/i.test(message)) {
          const kind: UploadKind = /insights|screenshot/i.test(message) ? "insights_screenshots" : /linkedin/i.test(message) ? "linkedin_pdf" : "resume";
          void uploadUnasked.current(kind);
        }
      }
    },
    onError: (message) => setError(message),
    onUnhandledClientToolCall: (call) => console.warn("[firstdollar] unhandled client tool call", call),
  });
  conversationRef.current = conversation;

  // An upload the agent didn't ask for: run request_upload ourselves, then send what was read as the
  // creator's turn (works before a session starts too). Without files, it opens the box and waits.
  const sendTextRef = useRef<(text: string, forAgent?: string) => void>(() => {});
  const uploadUnasked = useRef(async (_kind: UploadKind, _files?: File[]) => {});
  uploadUnasked.current = async (kind: UploadKind, files?: File[]) => {
    const pending = tools.request_upload({ kind }); // opens the box synchronously
    if (files) void submitUploadRef.current(files);
    const result = await pending;
    if (result.startsWith("No upload")) return;
    const label = kind === "linkedin_pdf" ? "LinkedIn PDF" : kind === "resume" ? "résumé" : "Insights screenshots";
    sendTextRef.current(`I attached my ${label}.`, `I attached my ${label}. [context, do not read aloud] ${result}`);
  };
  const submitUploadRef = useRef<(files: FileList | File[] | null) => Promise<void>>(async () => {});

  /** Start (or resume) the conversation. Voice asks for the mic; if denied, falls back to text. */
  const start = useCallback(
    async (wanted: "voice" | "text") => {
      setError(null);
      setNotice(null);
      setStarting(true);
      const token = ++startToken.current;
      const stale = () => token !== startToken.current;
      try {
        let mode = wanted;
        if (mode === "voice") {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((t) => t.stop());
          } catch {
            mode = "text";
            setNotice("Mic access wasn't allowed, so we'll type instead. You can switch any time.");
          }
        }
        if (stale()) return; // a newer start (e.g. switched to text while the mic prompt was open)
        const r = await fetch(signedUrlRoute, { cache: "no-store" }).then((x) => x.json()).catch((e) => ({ error: String(e) }));
        if (stale()) return;
        if (!r?.signedUrl) {
          setError(r?.error ?? "Couldn't start the conversation.");
          return;
        }
        const s = { ...ref.current, mode };
        set(s);
        // A typed answer is waiting: open by re-asking the question it answers, so the agent has
        // the right context and the screen doesn't jump to a "welcome back".
        const answering = pendingText.current != null;
        const prior = answering ? s.transcript.slice(0, -1) : s.transcript;
        const asked = [...prior].reverse().find((t) => t.role === "agent" && t.text.trim())?.text.trim();
        const opening = answering ? (asked ?? greeting(s.creatorName)) : (resumeLine(s) ?? greeting(s.creatorName));
        silentOpening.current = answering ? opening : null;
        conversation.startSession({
          signedUrl: r.signedUrl,
          textOnly: mode === "text",
          clientTools: tools,
          dynamicVariables: {
            creator_name: s.creatorName ?? "there",
            opening,
            session_context: sessionContext(s),
          },
          ...(mode === "text" ? { overrides: { conversation: { textOnly: true } } } : {}),
        });
      } finally {
        if (!stale()) setStarting(false);
      }
    },
    [conversation, signedUrlRoute, set, tools],
  );

  const stop = useCallback(() => conversation.endSession(), [conversation]);

  /** Switch voice <-> text: restart the session with the same state (the agent resumes where it was). */
  const switchMode = useCallback(
    async (target?: "voice" | "text") => {
      const next = target ?? (ref.current.mode === "voice" ? "text" : "voice");
      if (conversation.status === "connected" || conversation.status === "connecting") conversation.endSession();
      await new Promise((r) => setTimeout(r, 250)); // let the old session close
      await start(next);
    },
    [conversation, start],
  );

  /**
   * Send a typed message. With no session running, starts a text session and sends it on connect.
   * forAgent replaces what the agent receives (the transcript keeps text).
   */
  const sendText = useCallback(
    (text: string, forAgent?: string) => {
      const t = text.trim();
      if (!t) return;
      const sent = forAgent?.trim() || t;
      lastTyped.current = { text: sent, at: Date.now() };
      set(addTurn({ ...ref.current, mode: "text" }, "user", t, new Date().toISOString()));
      if (conversation.status === "connected") conversation.sendUserMessage(sent);
      else {
        pendingText.current = sent;
        if (conversation.status !== "connecting") void start("text");
      }
    },
    [conversation, set, start],
  );
  sendTextRef.current = sendText;

  /** Tap: if FirstDollar is talking, interrupt it; otherwise pause/resume listening. */
  const tap = useCallback(() => {
    if (conversation.status !== "connected") return;
    if (conversation.isSpeaking) conversation.sendUserActivity();
    else conversation.setMuted(!conversation.isMuted);
  }, [conversation]);

  const last = state.transcript.at(-1);
  const phase: VoicePhase =
    error && conversation.status !== "connected"
      ? "error"
      : conversation.status === "connecting" || (starting && conversation.status !== "connected")
        ? "connecting"
        : conversation.status !== "connected"
          ? "idle"
          : conversation.isMuted
            ? "muted"
            : conversation.isSpeaking
              ? "speaking"
              : last?.role === "user"
                ? "thinking"
                : "listening";

  const submitUpload = useCallback(async (files: FileList | File[] | null) => {
    const resolve = uploadResolve.current;
    uploadResolve.current = null;
    setUploadKind(null);
    if (!resolve) return;
    if (!files || !files.length) return resolve(null);
    resolve(await Promise.all([...files].slice(0, 6).map(fileToUpload)));
  }, []);
  submitUploadRef.current = submitUpload;

  /** Attach a résumé or LinkedIn PDF at any point, asked for or not. */
  const attachDocument = useCallback(
    async (files: FileList | File[] | null) => {
      const list = files ? [...files] : [];
      if (!list.length) return;
      if (uploadResolve.current) return submitUpload(list); // the agent's box is open: answer it
      await uploadUnasked.current(/linkedin|profile/i.test(list[0].name) ? "linkedin_pdf" : "resume", list.slice(0, 1));
    },
    [submitUpload],
  );

  const reset = useCallback(() => {
    if (conversation.status === "connected") conversation.endSession();
    set(newVoiceState(crypto.randomUUID(), new Date().toISOString()));
  }, [conversation, set]);

  return {
    ready,
    state,
    progress: progress(state),
    status: conversation.status,
    isSpeaking: conversation.isSpeaking,
    /** Live mic / speaker levels (0-1) for a visualizer; 0 when not connected. */
    levels: () =>
      conversation.status === "connected"
        ? { input: conversation.getInputVolume(), output: conversation.getOutputVolume() }
        : { input: 0, output: 0 },
    phase,
    mode: state.mode,
    isMuted: conversation.isMuted,
    setMuted: conversation.setMuted,
    tap,
    uploadKind,
    error,
    notice,
    resumeLine: resumeLine(state),
    start,
    stop,
    switchMode,
    sendText,
    submitUpload,
    attachDocument,
    reset,
  };
}
