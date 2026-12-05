/**
 * Step 5 (Launch week): seven days of outreach and posts, timed to the
 * model's launch curve. Kept on the profile under `launch`; the model never
 * reads it (it reads `past_sales`, which the results card fills in).
 */

import { summarise } from "@/lib/ask/form";
import { reachTarget } from "@/lib/ask/questions";
import type { ModelProfile } from "@/lib/profile/types";

export type TaskKind = "prep" | "dm" | "intro" | "post" | "story" | "followup";

/** Someone a friend can introduce the creator to, and what came of it. */
export type IntroTarget = { name: string; introduced: boolean; bought: boolean };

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
  /** Intro requests: the friend being asked, and the people they named (empty when they'll pass it around). */
  connector?: string;
  intros?: IntroTarget[];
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
  1: { title: "Launch", why: "The first day brings the most sales. Your closest people go first, and the friends who can introduce you get a message to pass on." },
  2: { title: "Reply and thank", why: "Answer everyone who wrote back. Thank buyers in public." },
  3: { title: "Show it working", why: "Proof: what's inside and what it does for someone. The rest of your connectors pass it on." },
  4: { title: "Second wave", why: "People who know you less well, now that there's proof." },
  5: { title: "Behind the scenes", why: "Why you made it. People buy from people." },
  6: { title: "Answer the doubts", why: "The questions stopping someone from buying." },
  7: { title: "Last call", why: "A clear end makes people decide." },
};

export type Doubt = "work" | "price" | "fit";

/**
 * What people a hop out said they'd need to believe before buying (the
 * "reaction" question on forwarded forms). The most common doubt sets the
 * day 3 and day 6 posts. Null until at least one stranger answered it.
 */
export function topDoubt(p: ModelProfile): { doubt: Doubt; n: number; of: number } | null {
  const picks = (p.ask?.network ?? []).filter((n) => n.degree >= 2).map((n) => n.reaction).filter((r): r is Doubt => r === "work" || r === "price" || r === "fit");
  if (!picks.length) return null;
  const counts = (["work", "price", "fit"] as const).map((d) => ({ doubt: d, n: picks.filter((x) => x === d).length }));
  const best = counts.sort((a, b) => b.n - a.n)[0]!;
  return { ...best, of: picks.length };
}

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
  const target = reachTarget(p);
  const forWho = target ? target.charAt(0).toLowerCase() + target.slice(1) : "[ADD: who it's for]";
  const connectors = summarise(p.ask?.responses ?? []).connectors;
  const maybes = maybeNames(p);
  const doubt = topDoubt(p);
  const heard = doubt ? `${doubt.n} of ${doubt.of} people who don't know you` : "";
  let i = 0;
  const task = (day: number, kind: TaskKind, title: string, copy = "", who?: string): LaunchTask => ({ id: `t${i++}`, day, kind, title, who, copy, done: false });

  const tasks: LaunchTask[] = [
    task(0, "prep", "Put the product on your Stan store and paste the link above"),
    task(0, "prep", "Export the PDF from Build it and upload it as the product file"),
    task(0, "prep", `Write down the names: ${plural(close, "close friend or family member", "close friends and family")}${acq ? `, ${plural(acq, "acquaintance")}` : ""}`),
    // Friends who know the people the creator wants to reach: close ties on launch day, the rest on day 3.
    ...connectors.map((c) => {
      const close = c.tie === "close" || c.tie === "friend";
      const who = c.first_name || "[name]";
      const names = c.names.length ? c.names.join(", ").replace(/, ([^,]*)$/, " and $1") : "";
      const ask = names ? `You mentioned you know ${names}. Would you mind passing this on to them?` : "Would you mind passing this to anyone you think it'd help?";
      return {
        ...task(
          close ? 1 : 3,
          "intro",
          names ? `Ask ${who} to introduce you to ${names}` : `Ask ${who} to pass it around`,
          `Hey ${who}! Thanks again for doing my form. ${n} is out now, for ${forWho}. ${ask}\n\nHere's something you can forward:\n\n"My friend ${first} just made ${n}, for ${forWho}. [ADD: one line on what it helps with]. ${price}: {link}"\n\nThank you!`,
          `${who}${names ? ` · knows ${names}` : " · will pass it around"}`,
        ),
        connector: who,
        intros: c.names.map((name) => ({ name, introduced: false, bought: false })),
      };
    }),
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
    doubt?.doubt === "work"
      ? task(3, "post", `Show the work is real (${heard} needed that first)`, `Here's what I actually built, before anyone asks: [ADD: the result, project or numbers behind ${n}]\n\nAnd one page from inside: [ADD: one page or tip, word for word]\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn")
      : task(3, "post", "Show what's inside", `Here's a look inside ${n}: [ADD: one page or tip from the product, word for word]\n\nThe whole thing: {link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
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
    doubt?.doubt === "price"
      ? task(6, "post", `Answer the price (${heard} weren't sure it's fair)`, `"Is ${n} worth ${price}?"\n\n[ADD: what it saves someone, in time or money, next to the price]\n\n[ADD: what you'd pay elsewhere for the same thing]\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn")
      : doubt?.doubt === "fit"
        ? task(6, "post", `Say exactly who it's for (${heard} weren't sure it's for them)`, `${n} is for ${forWho}. [ADD: two signs it's for you]\n\nIt's not for [ADD: who should skip it].\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn")
        : task(6, "post", "Answer the question people keep asking", `"[ADD: the question people ask about it]"\n\n[ADD: your honest answer]\n\n${n}: {link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    task(7, "post", "Last call", `Last day of launch week for ${n}. [ADD: what changes after today, e.g. the price goes up or the bonus goes away]\n\n{link}`, followers > 0 ? "Your followers" : "Your story or LinkedIn"),
    task(
      7,
      "followup",
      maybes.length ? `Nudge ${maybes.join(", ")}` : "Nudge anyone who said 'maybe'",
      `Hey ${maybes.length === 1 ? maybes[0] : "[name]"}, just a heads-up that today's the last day of launch week for ${n}. No pressure at all, here's the link if you want it: {link}`,
      maybes.length ? maybes.join(", ") : "Everyone who said maybe",
    ),
  ];

  return { product: n, price: product.price, link: "", start: null, tasks, written_by: "template", created_at: new Date().toISOString() };
}

/** Intro progress across the plan: per friend, and in total. */
export function introStats(plan: LaunchPlan) {
  const rows = plan.tasks
    .filter((t) => t.kind === "intro")
    .map((t) => ({
      connector: t.connector ?? "Someone",
      named: t.intros?.length ?? 0,
      introduced: t.intros?.filter((x) => x.introduced).length ?? 0,
      bought: t.intros?.filter((x) => x.bought).length ?? 0,
      asked: t.done,
    }));
  const sum = (k: "named" | "introduced" | "bought") => rows.reduce((s, r) => s + r[k], 0);
  return { rows, named: sum("named"), introduced: sum("introduced"), bought: sum("bought"), asked: rows.filter((r) => r.asked).length };
}

/** About the chance of at least one sale by the end of each day (Poisson on expected sales). */
export function firstSaleChance(expected: number[]): number[] {
  let cum = 0;
  return expected.map((e) => {
    cum += e;
    return 1 - Math.exp(-cum);
  });
}

/** First names of people who said maybe, on the form. */
export function maybeNames(p: ModelProfile): string[] {
  const names = (p.ask?.responses ?? [])
    .filter((r) => r.would_buy === "maybe" || Object.values(r.product_interest ?? {}).includes("maybe"))
    .map((r) => r.first_name)
    .filter(Boolean);
  return [...new Set(names)];
}

export type LoopStage = {
  id: "messages" | "asks" | "intros" | "buys" | "maybes";
  label: string;
  kept: number;
  of: number;
  /** The people or tasks still stuck at this stage. */
  open: string[];
};

/** Where the referral loop is dropping people, in the order a launch actually loses them. */
export function loopLeaks(plan: LaunchPlan, maybes: string[]): { headline: string; stages: LoopStage[] } {
  const dms = plan.tasks.filter((t) => t.kind === "dm");
  const dmOpen = dms.filter((t) => !t.done).map((t) => t.who || t.title);
  const asks = plan.tasks.filter((t) => t.kind === "intro");
  const asksOpen = asks.filter((t) => !t.done).map((t) => t.connector || "Someone");
  const named = asks.flatMap((t) => (t.intros ?? []).map((x) => ({ ...x, asked: t.done })));
  const introOpen = named.filter((x) => x.asked && !x.introduced).map((x) => x.name);
  const buyOpen = named.filter((x) => x.introduced && !x.bought).map((x) => x.name);
  const nudge = plan.tasks.find((t) => t.day === 7 && t.kind === "followup");
  const maybeOpen = maybes.length && nudge && !nudge.done ? maybes : [];

  const stages: LoopStage[] = [
    ...(dms.length ? [{ id: "messages" as const, label: "Messages to people you know", kept: dms.length - dmOpen.length, of: dms.length, open: dmOpen }] : []),
    ...(asks.length ? [{ id: "asks" as const, label: "Ask the friends who can introduce you", kept: asks.length - asksOpen.length, of: asks.length, open: asksOpen }] : []),
    ...(named.length ? [{ id: "intros" as const, label: "They make the introduction", kept: named.filter((x) => x.introduced).length, of: named.length, open: introOpen }] : []),
    ...(named.length ? [{ id: "buys" as const, label: "The person they named buys", kept: named.filter((x) => x.bought).length, of: named.filter((x) => x.introduced).length, open: buyOpen }] : []),
    ...(maybes.length ? [{ id: "maybes" as const, label: "Last-day nudge to people who said maybe", kept: nudge?.done ? maybes.length : 0, of: maybes.length, open: maybeOpen }] : []),
  ];

  const list = (xs: string[]) => {
    const shown = xs.slice(0, 4);
    const more = xs.length > 4 ? ` and ${xs.length - 4} more` : "";
    if (shown.length <= 1) return (shown[0] ?? "") + more;
    if (shown.length === 2) return `${shown[0]} and ${shown[1]}${more}`;
    return `${shown.slice(0, -1).join(", ")}, and ${shown[shown.length - 1]}${more}`;
  };
  const headline = asksOpen.length
    ? `The loop leaks at the ask. ${list(asksOpen)} can pass this on, and ${asksOpen.length === 1 ? "that message isn't" : "those messages aren't"} sent.`
    : introOpen.length
      ? `The loop leaks after the ask. ${list(introOpen)} ${introOpen.length === 1 ? "was" : "were"} named and ${introOpen.length === 1 ? "hasn't" : "haven't"} been introduced.`
      : buyOpen.length
        ? `The loop leaks at the sale. ${list(buyOpen)} ${buyOpen.length === 1 ? "was" : "were"} introduced and ${buyOpen.length === 1 ? "hasn't" : "haven't"} bought.`
        : dmOpen.length
          ? `The loop leaks in your own messages. ${dmOpen.length} of ${dms.length} ${dms.length === 1 ? "isn't" : "aren't"} sent.`
          : maybeOpen.length
            ? `The loop leaks on the maybes. ${list(maybeOpen)} still ${maybeOpen.length === 1 ? "hasn't" : "haven't"} had the last-day nudge.`
            : asks.length
              ? "Nothing in the loop is open. Every ask, intro, and message you planned is done."
              : "No one on the form can introduce you yet, so the loop only reaches the people you message yourself.";

  return { headline, stages };
}

export const withLink = (copy: string, link: string) => copy.replaceAll("{link}", link.trim() || "[ADD: your product link]");

export function dayDate(start: string | null, day: number): string | null {
  if (!start || day < 1) return null;
  const d = new Date(`${start}T12:00:00`);
  d.setDate(d.getDate() + day - 1);
  return d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });
}
