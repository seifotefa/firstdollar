/**
 * Builds the profile the model reads (POST /run, model/schema.md) from
 * everything the creator gave us: the interview (step 1), their accounts,
 * résumé and form answers (step 2), and product ideas (step 3).
 * Also lists each input and where it came from, for the screen to show.
 */

import { fitTallies, formFit, toWarmNetwork, summarise } from "@/lib/ask/form";
import type { CandidateProduct, ModelProfile } from "@/lib/profile/types";
import { primarySocial, socialStats, toAudience } from "@/lib/socials/audience";
import { PLATFORM_META } from "@/lib/socials/types";

export const PRODUCT_TYPES = [
  { value: "download", label: "Guide or template" },
  { value: "course", label: "Course" },
  { value: "meeting", label: "1:1 call" },
  { value: "webinar", label: "Live session" },
  { value: "community", label: "Community" },
  { value: "membership", label: "Membership" },
] as const;

/** Fields the platform keeps on the profile that the model doesn't read. */
const PLATFORM_ONLY = ["socials", "resume", "ask", "product_ideas", "model_run", "build", "launch", "reach_target", "launch_referral", "facts", "audience_brief", "track"] as const;

export type InputLine = { label: string; value: string; source: string };

export type ModelInput = {
  profile: Record<string, unknown>;
  lines: InputLine[];
  /** Things to fix before the model can run. */
  missing: string[];
};

const fmt = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export function buildModelInput(p: ModelProfile): ModelInput {
  const lines: InputLine[] = [];
  const missing: string[] = [];
  const out: Record<string, unknown> = { ...p };
  for (const k of PLATFORM_ONLY) delete out[k];
  out.schema_version = 2;

  // Audience: pulled accounts win; else whatever the profile has (the demo); else no audience yet.
  const real = (p.socials ?? []).filter((s) => s.source !== "demo");
  const audience = real.length ? toAudience(real, p.audience) : p.audience;
  out.audience = audience ?? { platform: null, followers: 0, avg_views_per_post: null, posts: [], segments: [] };
  const a = out.audience as NonNullable<ModelProfile["audience"]>;
  const posts = Array.isArray(a.posts) ? (a.posts as { views?: number }[]).filter((x) => (x.views ?? 0) > 0).length : 0;
  const primary = primarySocial(real);
  lines.push({
    label: "Audience",
    value: a.followers ? `${fmt(a.followers)} followers${a.platform ? ` on ${PLATFORM_META[a.platform as keyof typeof PLATFORM_META]?.label ?? a.platform}` : ""}` : "No audience yet",
    source: real.length ? "Pulled from your account" : p.audience ? "Your profile" : "Step 2",
  });
  if (posts) lines.push({ label: "Recent posts", value: `${posts} with views`, source: real.length ? "Pulled from your account" : "Your profile" });

  // Warm network: the form when there is one, else what the profile already has.
  // The creator's own count wins; else the interview's number, so making a form never shrinks it.
  const responses = p.ask?.responses ?? [];
  const typical = primary ? socialStats(primary).median_views : (a.avg_views_per_post ?? null);
  const hops = p.ask?.network ?? [];
  const warm = p.ask ? toWarmNetwork(responses, p.ask.reachable_contacts ?? p.warm_network?.reachable_contacts, typical, hops, p.launch_referral ?? null) : null;
  if (warm) out.warm_network = warm;
  const wn = out.warm_network as ModelProfile["warm_network"];
  if (wn) {
    lines.push({
      label: "People you can message",
      value: `${wn.reachable_contacts}, ${Math.round(wn.known_personally_share * 100)}% of reach knows you${hops.filter((n) => n.degree >= 2).length ? `, ${hops.filter((n) => n.degree >= 2).length} a hop out` : ""}`,
      source: warm ? (responses.length ? "Your number + the form" : "Your number") : "Your profile",
    });
  }
  if (warm?.referral) {
    const chain = hops.filter((n) => n.degree >= 2 && !n.contact).length;
    lines.push({
      label: "Referral chain",
      value: `${warm.referral.opted_in_contacts} opted in to hear at launch${chain ? `, ${chain} reached only through someone else` : ""}${warm.referral_observed ? `, ${warm.referral_observed.length} hop${warm.referral_observed.length === 1 ? "" : "s"} observed` : ""}`,
      source: warm.referral_observed ? "Your people + Track it" : "Your people",
    });
  }
  if (responses.length) {
    const s = summarise(responses);
    lines.push({
      label: "Form answers",
      value: `${s.n} answered, ${s.would_buy_yes + s.would_buy_maybe} would buy${s.median_price != null ? `, fair price $${s.median_price}` : ""}`,
      source: "Your people",
    });
  }

  // Time.
  const hours = p.constraints?.hours_per_week;
  if (hours == null) missing.push("How many hours a week you can spend (step 1)");
  else lines.push({ label: "Time", value: `${hours} h a week, ${hours * 4} h this month`, source: "Step 1" });
  if (typeof p.constraints?.calls !== "boolean") missing.push("Whether you're open to calls (step 1)");
  else lines.push({ label: "1:1 calls", value: p.constraints.calls ? "Open to them" : "No calls", source: "Step 1" });

  if (!a.followers && !wn) missing.push("Either an account (step 2) or how many people you can message (step 2)");

  // Products: the profile's own candidates (demo, or ai-agent later), else the creator's ideas.
  const base = (p.candidate_products?.length ? p.candidate_products : ideasToCandidates(p)) ?? [];
  // The form's "would you pay for this?" answers move each idea's fit.
  const tally = fitTallies(responses, hops);
  let adjusted = 0;
  const candidates = base.map((c) => {
    const f = c.fit_score as { mean?: number; sd?: number } | number | undefined;
    const prior = typeof f === "number" ? { mean: f, sd: 0.1 } : { mean: f?.mean ?? 0.5, sd: f?.sd ?? 0.2 };
    const fit = formFit(tally, c.name, prior);
    if (!fit) return c;
    adjusted += 1;
    return { ...c, fit_score: fit };
  });
  out.candidate_products = candidates;
  if (adjusted) lines.push({ label: "Idea fit", value: `${adjusted} adjusted by your people's answers`, source: "Your people" });
  // No ideas is fine: FirstDollar (ai) generates candidates on the server.
  if (candidates.length) lines.push({ label: "Product ideas", value: `${candidates.length} to compare`, source: p.candidate_products?.length ? "Your profile" : "You" });

  return { profile: out, lines, missing };
}

export type ProductIdea = { name: string; type: string; price: number | null };

/** Ideas typed by the creator. Fit is neutral until ai-agent's scoring is connected. */
function ideasToCandidates(p: ModelProfile): CandidateProduct[] {
  const ideas = (p.product_ideas as ProductIdea[] | undefined) ?? [];
  return ideas
    .filter((i) => i.name.trim())
    .map((i) => ({
      name: i.name.trim(),
      type: i.type,
      ...(i.price ? { price: i.price } : {}),
      target_segment: "all segments",
      fit_score: { mean: 0.5, sd: 0.2, source: "not judged yet" },
      source: "creator",
    }));
}
