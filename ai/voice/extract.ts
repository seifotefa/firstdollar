// Voice transcript → model profile (server side). The interview text is the user's own final
// transcript turns, so every quote the pipeline keeps is verbatim; quoteFailures() proves it.
import { mergeAudience } from "../src/audience";
import type { InterviewState } from "../src/interview";
import { buildProfileFrom } from "../src/interview/extract";
import { corpusOf } from "../src/interview/quotes";
import { runModel } from "../src/model";
import { precheck } from "../src/recommend";
import { FACTOR_KEYS, type Audience, type Profile, type ProfileInput } from "../src/types";
import { interviewOf, type VoiceOnboardingState } from "./state";

const PROFILE_PREFIXES = ["constraints.", "warm_network.", "audience.", "creator.", "past_sales."];

function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let o = obj;
  for (const k of parts.slice(0, -1)) {
    if (o[k] == null || typeof o[k] !== "object") o[k] = {};
    o = o[k] as Record<string, unknown>;
  }
  o[parts[parts.length - 1]] = value;
}

export async function buildVoiceProfile(s: VoiceOnboardingState): Promise<ProfileInput> {
  const date = s.updatedAt.slice(0, 10);
  const pseudo: InterviewState = {
    sessionId: s.sessionId,
    turns: [],
    answers: interviewOf(s),
    current: null,
    followedUp: [],
    documents: s.documents.map((d) => ({ name: d.name, text: d.text })),
    audienceKnown: true,
    done: true,
  };
  const fieldAudience: Partial<Audience> = {};
  for (const [p, f] of Object.entries(s.fields)) if (p.startsWith("audience.")) setPath(fieldAudience as Record<string, unknown>, p.slice(9), f.value);
  const audience = mergeAudience(s.audience, fieldAudience);
  const profile = await buildProfileFrom(pseudo, {
    audience,
    audienceSources: s.audienceSources,
    creator: { name: s.creatorName ?? undefined, handle: s.instagram?.handle },
  });
  const sources = (profile.sources ??= {});
  sources.interview = `voice interview, ${date}`;

  // What the creator said explicitly (update_field) wins over what extraction inferred.
  for (const [p, f] of Object.entries(s.fields)) {
    if (!PROFILE_PREFIXES.some((x) => p.startsWith(x))) continue; // build.* and launch.* aren't model inputs
    setPath(profile as Record<string, unknown>, p, f.value);
    sources[p] = `${f.source}, ${date}`;
  }
  const wn = profile.warm_network as Record<string, unknown> | null | undefined;
  if (wn && (typeof wn.reachable_contacts !== "number" || typeof wn.known_personally_share !== "number")) {
    profile.warm_network = null; // the model needs both or neither
    sources.warm_network = "missing";
  } else if (wn) {
    wn.source ??= "voice interview";
    sources.warm_network ??= `voice interview, ${date}`;
  }
  return profile;
}

/** Quotes in the profile that are not word for word in profile.interview (should always be empty). */
export function quoteFailures(p: ProfileInput): string[] {
  const corpus = corpusOf(p.interview ?? {});
  const quotes = [
    ...(p.skills ?? []).map((x) => x.evidence_quote ?? "").filter(Boolean),
    ...(p.story?.evidence_quotes ?? []),
    ...((p as Record<string, unknown>).experiences as { evidence_quote?: string }[] | undefined ?? []).map((x) => x.evidence_quote ?? "").filter(Boolean),
    ...FACTOR_KEYS.flatMap((k) => p.factors?.[k]?.quotes ?? []),
  ];
  return quotes.filter((q) => !corpus.includes(q));
}

/** Will POST /run accept this profile? Probes with a placeholder product; product problems are ignored. */
export async function validateProfile(p: ProfileInput): Promise<string[]> {
  const pre = precheck(p);
  if (pre.length) return pre;
  const run = await runModel({ ...p, candidate_products: [{ name: "probe", type: "download", fit_score: 0.5 }] } as Profile);
  if (run.ok) return [];
  if ("error" in run) return [run.error];
  return run.problems.filter((x) => !x.startsWith("candidate_products"));
}

/** Quick win after step 1: the strongest judged factor with its own quote. */
export function strongestFactor(p: ProfileInput): { factor: string; mean: number; quote: string } | null {
  const f = p.factors;
  if (!f) return null;
  const best = FACTOR_KEYS.filter((k) => k !== "reach" && !f[k].insufficient_evidence).sort((a, b) => f[b].mean - f[a].mean)[0];
  return best ? { factor: best.replace(/_/g, " "), mean: f[best].mean, quote: f[best].quotes[0] } : null;
}

/** Quick win after step 2: how many people see a typical post (from the data, never estimated). */
export function viewsPerPost(p: ProfileInput): number | null {
  const a = p.audience;
  if (a.avg_views_per_post) return Math.round(a.avg_views_per_post);
  const views = (a.posts ?? []).filter((x) => !x.sponsored && x.views > 0).map((x) => x.views).sort((x, y) => x - y);
  if (views.length < 5) return null;
  return Math.round(views[Math.floor(views.length / 2)]);
}
