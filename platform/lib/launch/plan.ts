/**
 * Step 5 (Launch week): seven days of outreach and posts, timed to the
 * model's launch curve. Kept on the profile under `launch`; the model never
 * reads it (it reads `past_sales`, which the results card fills in).
 */

import type { ModelProfile } from "@/lib/profile/types";

export type TaskKind = "prep" | "dm" | "post" | "story" | "followup";

export type LaunchTask = {
  id: string;
  /** 0 is "before launch". */
  day: number;
  kind: TaskKind;
  title: string;
  /** Who it goes to, e.g. "15 close friends and family". */
  who?: string;
  /** Message or post text. {link} becomes the product link. Empty for prep tasks. */
  copy: string;
  done: boolean;
};

export type LaunchPlan = {
  product: string;
  price: number | null;
  /** The product's checkout link (Stan store). */
  link: string;
  /** First launch day, yyyy-mm-dd, for showing dates. */
  start: string | null;
  tasks: LaunchTask[];
  written_by: "template" | "ai";
  created_at: string;
};

/** Push days: the days the model's curve says matter most. */
export const PUSH_DAYS = [1, 3, 4, 7];

export const DAY_THEMES: Record<number, { title: string; why: string }> = {
  0: { title: "Get ready", why: "Everything set up before anyone hears about it." },
  1: { title: "Launch", why: "The first day brings the most sales. Your closest people go first." },
  2: { title: "Reply and thank", why: "Answer everyone who wrote back. Thank buyers in public." },
  3: { title: "Show it working", why: "Proof: what's inside and what it does for someone." },
  4: { title: "Second wave", why: "People who know you less well, now that there's proof." },
  5: { title: "Behind the scenes", why: "Why you made it. People buy from people." },
  6: { title: "Answer the doubts", why: "The questions stopping someone from buying." },
  7: { title: "Last call", why: "A clear end makes people decide." },
};

/** The model's warm network split, with sensible fallbacks. */
function network(p: ModelProfile) {
  const wn = p.model_run?.result.warm_network as { reachable_contacts?: number; close_contacts?: number; acquaintance_contacts?: number } | null | undefined;
  const reach = wn?.reachable_contacts ?? p.warm_network?.reachable_contacts ?? 0;
  const close = wn?.close_contacts ?? Math.round(reach * 0.3);
  const acq = wn?.acquaintance_contacts ?? Math.max(0, reach - close);
  return { reach, close, acq, rest: Math.max(0, reach - close - acq) };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A starting plan with copy the creator edits (or has the AI write). */
export function templatePlan(p: ModelProfile, product: { name: string; price: number | null }): LaunchPlan {
  const { close, acq, rest } = network(p);
  const followers = p.audience?.followers ?? 0;
  const first = (p.creator?.name ?? "").split(/\s+/)[0] || "[ADD: your name]";
  const price = product.price ? `$${product.price}` : "[ADD: price]";
  const n = product.name;
  let i = 0;
  const task = (day: number, kind: TaskKind, title: string, copy = "", who?: string): LaunchTask => ({ id: `t${i++}`, day, kind, title, who, copy, done: false });

  const tasks: LaunchTask[] = [
    task(0, "prep", "Put the product on your Stan store and paste the link above"),
    task(0, "prep", "Export the PDF from Build it and upload it as the product file"),
    task(0, "prep", `Write down the names: ${plural(close, "close friend or family member", "close friends and family")}${acq ? `, ${plural(acq, "acquaintance")}` : ""}`),
    task(
      1,
      "dm",
      "Message your closest people, one by one",
      `Hey [name]! I just finished something I've been working on: ${n}. [ADD: one line on what it helps with]. It's ${price}. You're one of the first people I'm telling, so I'd love it if you took a look: {link}\n\nAnd if it's not for you, would you know someone it'd help?`,
      plural(close, "close contact"),
    ),
    ...(followers > 0
      ? [task(1, "post", "Announce it on your main account", `It's live: ${n}.\n\n[ADD: the problem it solves, in your words]\n\nInside: [ADD: the 3 things they get]\n\n${price}, link in bio: {link}`, plural(followers, "follower"))]
      : [task(1, "story", "Post it where your friends will see it", `I made something: ${n}. [ADD: who it's for]. ${price}. {link}`, "Your story, LinkedIn or group chats")]),
    task(2, "followup", "Reply to everyone who answered, thank anyone who bought", `Thank you so much for grabbing ${n}! If anything's unclear, just reply here. I'd really like to hear what you think after you've tried it.`, "Everyone who replied"),
    task(3, "post", "Show what's inside", `Here's a look inside ${n}: [ADD: one page or tip from the product, word for word]\n\nThe whole thing: {link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    ...(rest > 0 ? [task(3, "dm", "Message the rest of your list", `Hey [name], quick one: I just launched ${n}. [ADD: one line on what it helps with]. Thought of you because [ADD: why them]. {link}`, plural(rest, "contact"))] : []),
    ...(acq > 0
      ? [
          task(
            4,
            "dm",
            "Message acquaintances, with a reason it's for them",
            `Hi [name], it's ${first}. Hope you're well! I just put out ${n}, for [ADD: who it's for]. [ADD: one result or reaction from the first buyers]. Thought it might be useful for you or someone you know: {link}`,
            plural(acq, "acquaintance"),
          ),
        ]
      : []),
    task(4, "followup", "Ask your first buyers for one line you can share", `Hey [name], has ${n} been useful so far? If you've got 30 seconds, one sentence on what you liked would help me a lot (I'd share it with your first name only, if that's OK).`, "First buyers"),
    task(5, "post", "Why you made it", `Why I made ${n}: [ADD: the moment you realised people needed this]\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    task(6, "post", "Answer the question people keep asking", `"[ADD: the question people ask about it]"\n\n[ADD: your honest answer]\n\n${n}: {link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    task(7, "post", "Last call", `Last day of launch week for ${n}. [ADD: what changes after today, e.g. the price goes up or the bonus goes away]\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    task(7, "followup", "Nudge anyone who said 'maybe'", `Hey [name], just a heads-up that today's the last day of launch week for ${n}. No pressure at all, here's the link if you want it: {link}`, "Everyone who said maybe"),
  ];

  return { product: n, price: product.price, link: "", start: null, tasks, written_by: "template", created_at: new Date().toISOString() };
}

/** About the chance of at least one sale by the end of each day (Poisson on expected sales). */
export function firstSaleChance(expected: number[]): number[] {
  let cum = 0;
  return expected.map((e) => {
    cum += e;
    return 1 - Math.exp(-cum);
  });
}

export const withLink = (copy: string, link: string) => copy.replaceAll("{link}", link.trim() || "[ADD: your product link]");

export function dayDate(start: string | null, day: number): string | null {
  if (!start || day < 1) return null;
  const d = new Date(`${start}T12:00:00`);
  d.setDate(d.getDate() + day - 1);
  return d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });
}
