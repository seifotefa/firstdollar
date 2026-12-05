// Client tools for the FirstDollar agent (browser-safe: no Node imports).
// Names and parameters must match voice/agent/agent.config.json exactly (check.ts verifies).
// Each handler returns a short string the agent can speak, and pushes a silent context update.
import config from "./agent/agent.config.json";
import {
  ANSWER_KEYS,
  type AnswerKey,
  type Card,
  type PickSummary,
  STEPS,
  type UploadKind,
  type VoiceOnboardingState,
  type VoiceStep,
  contextLine,
  progress,
  saveAnswer,
  setStep,
  updateField,
} from "./state";

export const TOOL_NAMES = config.tools.map((t) => t.name);

/** Routes the tools call. Defaults match the board REQUEST; platform can override. */
export type VoiceRoutes = {
  step: string; // POST { state, step }
  recommend: string; // POST { state }
  upload: string; // POST { state, kind, files }
  instagram: string; // platform-agent's Apify route: POST { handle, consent } -> { audience, sources? }
  questionnaire: (creatorId: string) => string; // public page URL
};
export const DEFAULT_ROUTES: VoiceRoutes = {
  step: "/api/voice/step",
  recommend: "/api/voice/recommend",
  upload: "/api/voice/upload",
  instagram: "/api/audience/instagram",
  questionnaire: (id) => `/ask/${encodeURIComponent(id)}`,
};

export type UploadFile = { name: string; mime: string; bytesBase64: string };

/**
 * Optional host-app actions. When the app provides one, the tool uses it instead of its default
 * route, so the voice agent writes into the app's own storage (one profile, not two).
 */
export type VoiceActions = {
  /** Pull a public Instagram account; return the model's audience block. */
  connectInstagram?: (handle: string) => Promise<{ audience: VoiceOnboardingState["audience"]; sources?: Record<string, string> } | { error: string }>;
  /** Create (or reuse) the audience form; return its public link. */
  createQuestionnaire?: () => Promise<{ link: string } | { error: string }>;
  /** Read an uploaded résumé / LinkedIn PDF; return a short spoken summary. */
  readDocument?: (kind: "resume" | "linkedin_pdf", files: UploadFile[]) => Promise<{ spoken: string; text?: string; name?: string } | { error: string }>;
  /** Run the recommendations on the app's profile; return the picks and what to say. */
  recommend?: (state: VoiceOnboardingState) => Promise<{ picks: PickSummary[]; spoken: string } | { error: string; questions?: string[] }>;
};

export type ToolDeps = {
  get: () => VoiceOnboardingState;
  set: (s: VoiceOnboardingState) => void;
  post: (url: string, body: unknown) => Promise<any>; // JSON POST; resolves to the parsed body, errors as { error }
  openUpload: (kind: UploadKind) => Promise<UploadFile[] | null>; // null = cancelled
  contextual: (text: string) => void; // sendContextualUpdate
  now?: () => string;
  origin?: string; // for absolute questionnaire links
  routes?: Partial<VoiceRoutes>;
  onStep?: (step: VoiceStep) => void;
  onHandoff?: (target: "editor" | "launch_plan", state: VoiceOnboardingState) => void;
  actions?: VoiceActions;
};

const PROFILE_PATHS = /^(constraints|warm_network|audience|creator|past_sales)\.[a-z_]+$|^(build|launch)\.[a-z_]+$/;

/** update_field values arrive as text; turn them into numbers, booleans or lists. */
export function parseValue(path: string, raw: string): unknown {
  const v = raw.trim();
  if (/^\[.*\]$/s.test(v)) {
    try {
      return JSON.parse(v);
    } catch {
      /* fall through */
    }
  }
  if (/^(true|yes|yeah|yep)$/i.test(v)) return true;
  if (/^(false|no|nope)$/i.test(v)) return false;
  const num = v.replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*(k|m|%)?$/i);
  if (num) {
    let n = Number(num[1]);
    if (num[2]?.toLowerCase() === "k") n *= 1_000;
    if (num[2]?.toLowerCase() === "m") n *= 1_000_000;
    if (num[2] === "%" || (path.endsWith("_share") && n > 1)) n /= 100;
    return n;
  }
  if (path.endsWith("key_ideas") || path.endsWith("platforms") || path.endsWith("warm_contacts")) {
    return v.split(/,|;|\band\b/i).map((x) => x.trim()).filter(Boolean);
  }
  return v;
}

function bytesNote(r: unknown): string | null {
  return r && typeof r === "object" && "error" in r ? String((r as { error: string }).error) : null;
}

export function createVoiceTools(deps: ToolDeps): Record<string, (params: any) => Promise<string>> {
  const routes = { ...DEFAULT_ROUTES, ...deps.routes };
  const now = deps.now ?? (() => new Date().toISOString());
  const commit = (s: VoiceOnboardingState) => {
    deps.set(s);
    deps.contextual(contextLine(s));
  };
  const card = (c: Card) => commit({ ...deps.get(), card: c });

  const tools: Record<string, (params: any) => Promise<string>> = {
    async save_answer({ key, text }: { key: string; text: string }) {
      if (!(ANSWER_KEYS as readonly string[]).includes(key)) return `Unknown key ${key}. Use one of: ${ANSWER_KEYS.join(", ")}.`;
      const { state, turns } = saveAnswer(deps.get(), key as AnswerKey, String(text ?? ""), now());
      commit({ ...state, card: { type: "profile" } });
      return turns.length ? "Saved." : "Saved, but I couldn't match it to something they said. Ask them to say it in their own words.";
    },

    async update_field({ path, value, source }: { path: string; value: string; source: string }) {
      if (!PROFILE_PATHS.test(path)) return `Can't set ${path}. Use a path like constraints.hours_per_week.`;
      const v = parseValue(path, String(value));
      let s = updateField(deps.get(), path, v, source || "voice interview", now());
      if (path === "creator.name" && typeof v === "string") s = { ...s, creatorName: v.split(" ")[0] };
      commit(s);
      return `Set ${path}.`;
    },

    async request_upload({ kind }: { kind: UploadKind }) {
      if (!["resume", "linkedin_pdf", "insights_screenshots"].includes(kind)) return "Unknown upload kind.";
      card({ type: "upload", kind });
      const files = await deps.openUpload(kind);
      if (!files?.length) {
        card({ type: "profile" });
        return "No upload. Carry on with the questions.";
      }
      if (kind !== "insights_screenshots" && deps.actions?.readDocument) {
        const d = await deps.actions.readDocument(kind, files);
        if ("error" in d) return `The upload didn't work (${d.error}). Carry on with the questions.`;
        const cur = deps.get();
        commit({
          ...cur,
          documents: d.text ? [...cur.documents, { kind, name: d.name ?? files[0].name, text: d.text }] : cur.documents,
          card: { type: "profile" },
          updatedAt: now(),
        });
        return d.spoken;
      }
      const r = await deps.post(routes.upload, { state: deps.get(), kind, files });
      const err = bytesNote(r);
      if (err) return `The upload didn't work (${err}). Carry on with the questions.`;
      commit(r.state);
      return r.spoken;
    },

    async connect_instagram({ handle, consent }: { handle: string; consent: boolean }) {
      if (consent !== true) return "Ask for their consent first. Only call this after a clear yes.";
      const h = String(handle ?? "").replace(/^@/, "").trim();
      if (!/^[\w.]{1,30}$/.test(h)) return "That handle doesn't look right. Ask them to spell it.";
      const r = deps.actions?.connectInstagram ? await deps.actions.connectInstagram(h) : await deps.post(routes.instagram, { handle: h, consent: true });
      const err = bytesNote(r);
      if (err || !r?.audience) {
        return "Couldn't reach Instagram right now. Ask for their follower count and how many views a typical post gets.";
      }
      const audience = r.audience as VoiceOnboardingState["audience"];
      const s = deps.get();
      const posts = audience.posts?.length ?? 0;
      commit({
        ...s,
        audience: { ...s.audience, ...audience },
        audienceSources: { ...s.audienceSources, ...(r.sources ?? { "audience.followers": `instagram public profile (@${h}), ${now().slice(0, 10)}` }) },
        instagram: { handle: h, followers: audience.followers ?? null, posts },
        card: { type: "profile" },
        updatedAt: now(),
      });
      return `Found ${audience.followers != null ? `${audience.followers} followers` : "the profile"} and ${posts} recent posts.`;
    },

    async share_questionnaire() {
      const s = deps.get();
      let link = `${deps.origin ?? ""}${routes.questionnaire(s.creatorId)}`;
      if (deps.actions?.createQuestionnaire) {
        const q = await deps.actions.createQuestionnaire();
        if ("error" in q) return `Couldn't make the questionnaire link (${q.error}). Say you'll set it up on the next screen.`;
        link = q.link;
      }
      card({ type: "questionnaire", link });
      return `The link is on screen: ${link}. They can share it with friends and followers.`;
    },

    async get_progress() {
      const p = progress(deps.get());
      card({ type: "progress" });
      return `${p.line}. Still needed this step: ${p.missingThisStep.join(", ") || "nothing"}.`;
    },

    async run_recommendations() {
      if (deps.actions?.recommend) {
        const a = await deps.actions.recommend(deps.get());
        if ("error" in a) return a.questions?.length ? `Before I can run it I need: ${a.questions.join(" ")}` : `The model couldn't run (${a.error}). Apologize briefly and offer to try again.`;
        commit({ ...deps.get(), picks: a.picks, card: { type: "pick", rank: 1 }, updatedAt: now() });
        return a.spoken;
      }
      const r = await deps.post(routes.recommend, { state: deps.get() });
      if (r?.questions?.length) return `Before I can run it I need: ${r.questions.join(" ")}`;
      const err = bytesNote(r);
      if (err) return `The model couldn't run (${err}). Apologize briefly and offer to try again.`;
      commit(r.state);
      return r.spoken;
    },

    async choose_product({ rank }: { rank: number }) {
      const s = deps.get();
      const pick = s.picks?.find((p) => p.rank === Number(rank));
      if (!pick) return "There's no pick with that rank yet. Run the recommendations first.";
      const next = setStep({ ...s, chosen: { rank: pick.rank, name: pick.name }, card: { type: "outline" } }, "build", now());
      commit(next);
      deps.onStep?.("build");
      return `Locked in ${pick.name}. Now outline it: who it's for, three to five key ideas, and their best story.`;
    },

    async set_step({ step }: { step: VoiceStep }) {
      if (!(STEPS as readonly string[]).includes(step)) return `Unknown step ${step}.`;
      const s = deps.get();
      if (step === s.step) return `Already on ${step}.`;
      let spoken = `Moved to ${step}.`;
      const forward = STEPS.indexOf(step) > STEPS.indexOf(s.step);
      if (forward && STEPS.indexOf(s.step) <= STEPS.indexOf("people")) {
        const r = await deps.post(routes.step, { state: s, step });
        const err = bytesNote(r);
        if (err) return `Couldn't move on (${err}). Keep going with this step.`;
        commit(r.state);
        if (r.problems?.length) return r.spoken;
        spoken = r.spoken;
      } else {
        commit(setStep(s, step, now()));
      }
      deps.onStep?.(step);
      const after = deps.get();
      if (step === "launch") deps.onHandoff?.("editor", after);
      if (step === "launch" && after.fields["launch.start_day"]) deps.onHandoff?.("launch_plan", after);
      return spoken;
    },

    async show_card({ type, data }: { type: string; data?: string }) {
      let extra: Record<string, unknown> = {};
      try {
        extra = data ? JSON.parse(data) : {};
      } catch {
        extra = {};
      }
      const s = deps.get();
      switch (type) {
        case "pick": {
          const rank = Number(extra.rank ?? 1) as 1 | 2 | 3;
          if (!s.picks?.some((p) => p.rank === rank)) return "No picks yet.";
          card({ type: "pick", rank });
          break;
        }
        case "strength":
          if (!s.strengths) return "No strength computed yet; it comes after step 1.";
          card({ type: "strength", ...s.strengths });
          break;
        case "reach": {
          if (s.card?.type === "reach") break;
          return "Reach comes from the data after step 2.";
        }
        case "questionnaire":
          return tools.share_questionnaire({});
        case "launch":
          card({ type: "launch" });
          if (s.fields["launch.start_day"]) deps.onHandoff?.("launch_plan", deps.get());
          break;
        case "profile":
        case "progress":
        case "outline":
          card({ type } as Card);
          break;
        default:
          return `Unknown card ${type}.`;
      }
      return "Showing it.";
    },
  };
  return tools;
}
