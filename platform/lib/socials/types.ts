/**
 * One creator's public account on one platform, normalised across Instagram,
 * TikTok, X, LinkedIn and GitHub. Aggregates only: nothing about individual followers.
 * Safe to import from client components.
 */

export const SOCIAL_PLATFORMS = ["instagram", "tiktok", "x", "linkedin", "github"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type SocialPost = {
  /** YYYY-MM-DD */
  date: string | null;
  label: string;
  url: string | null;
  /** Null when the platform doesn't show views publicly (Instagram photos, LinkedIn). */
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  reposts: number | null;
  sponsored: boolean;
  pinned: boolean;
};

export type SocialProfile = {
  platform: SocialPlatform;
  handle: string;
  url: string;
  name: string | null;
  bio: string | null;
  followers: number;
  following: number | null;
  /** Total posts on the account, when the platform reports it. */
  post_count: number | null;
  verified: boolean;
  /** Most recent posts first. */
  posts: SocialPost[];
  /** ISO timestamp of the pull. */
  fetched_at: string;
  /** apify = paid scrape; api = a free public API (GitHub); oauth = the creator signed in; demo = the fixture. */
  source: "apify" | "api" | "oauth" | "demo";
};

export const PLATFORM_META: Record<
  SocialPlatform,
  { label: string; placeholder: string; urlFor: (handle: string) => string; posts: string }
> = {
  instagram: {
    label: "Instagram",
    placeholder: "@yourhandle or instagram.com/yourhandle",
    urlFor: (h) => `https://www.instagram.com/${h}/`,
    posts: "Posts",
  },
  tiktok: {
    label: "TikTok",
    placeholder: "@yourhandle or tiktok.com/@yourhandle",
    urlFor: (h) => `https://www.tiktok.com/@${h}`,
    posts: "Videos",
  },
  x: {
    label: "X",
    placeholder: "@yourhandle or x.com/yourhandle",
    urlFor: (h) => `https://x.com/${h}`,
    posts: "Posts",
  },
  linkedin: {
    label: "LinkedIn",
    placeholder: "linkedin.com/in/your-name",
    urlFor: (h) => `https://www.linkedin.com/in/${h}/`,
    posts: "Posts",
  },
  github: {
    label: "GitHub",
    placeholder: "@yourhandle or github.com/yourhandle",
    urlFor: (h) => `https://github.com/${h}`,
    posts: "Repos",
  },
};

const HOSTS: Record<SocialPlatform, RegExp> = {
  instagram: /(?:^|\.)instagram\.com$/,
  tiktok: /(?:^|\.)tiktok\.com$/,
  x: /(?:^|\.)(?:x|twitter)\.com$/,
  linkedin: /(?:^|\.)linkedin\.com$/,
  github: /(?:^|\.)github\.com$/,
};

const VALID: Record<SocialPlatform, RegExp> = {
  instagram: /^[a-z0-9._]{1,30}$/i,
  tiktok: /^[a-z0-9._]{2,24}$/i,
  x: /^[a-z0-9_]{1,15}$/i,
  linkedin: /^[a-z0-9\-_%]{3,100}$/i,
  github: /^[a-z0-9](?:[a-z0-9-]{0,38})$/i,
};

/**
 * Turns whatever the creator typed (@handle, handle, or a profile URL) into a
 * bare handle. Returns null if it doesn't look like one.
 */
export function parseHandle(platform: SocialPlatform, raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;

  if (/^(https?:\/\/)?([a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\//i.test(value)) {
    try {
      const url = new URL(value.startsWith("http") ? value : `https://${value}`);
      if (!HOSTS[platform].test(url.hostname.toLowerCase())) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      if (platform === "linkedin") {
        const i = parts.indexOf("in");
        value = i >= 0 ? (parts[i + 1] ?? "") : "";
      } else {
        value = parts[0] ?? "";
      }
    } catch {
      return null;
    }
  }

  value = value.replace(/^@/, "");
  return VALID[platform].test(value) ? value : null;
}

const KEYWORDS: [SocialPlatform, RegExp][] = [
  ["instagram", /\b(instagram|insta|ig)\b/i],
  ["tiktok", /\btik ?tok\b/i],
  ["x", /\b(twitter|x)\b/i],
  ["linkedin", /\blinked ?in\b/i],
  ["github", /\bgit ?hub\b/i],
];

/**
 * Every account named in a free-text answer ("ig @seifoai, github.com/seifotefa").
 * Profile links are matched by host; an @handle takes the platform named next to it,
 * else Instagram. One per platform, first one wins.
 */
export function findSocials(text: string): { platform: SocialPlatform; handle: string }[] {
  const found = new Map<SocialPlatform, string>();
  for (const part of text.split(/[\n,;]+|\s+and\s+|\s+&\s+/i)) {
    for (const m of part.matchAll(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\/[^\s,;)]+/gi)) {
      for (const p of SOCIAL_PLATFORMS) {
        const h = parseHandle(p, m[0]);
        if (h && !found.has(p)) found.set(p, h);
      }
    }
    const at = part.replace(/(?:https?:\/\/)?\S+\.[a-z]{2,}\/\S*/gi, "").match(/(?:^|[\s(:])@([a-z0-9._-]+)/i)?.[1]?.replace(/\.+$/, "");
    if (!at) continue;
    const platform = KEYWORDS.find(([, re]) => re.test(part))?.[0] ?? "instagram";
    const h = parseHandle(platform, at);
    if (h && !found.has(platform)) found.set(platform, h);
  }
  return [...found].map(([platform, handle]) => ({ platform, handle }));
}
