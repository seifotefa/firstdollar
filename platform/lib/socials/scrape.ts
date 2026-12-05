/**
 * Server only. Pulls a creator's public profile and recent posts from one
 * platform through Apify and normalises it to SocialProfile.
 *
 * Actors (all no-cookie, pay per result):
 *   instagram  apify/instagram-profile-scraper + apify/instagram-reel-scraper (views)
 *   tiktok     clockworks/tiktok-scraper         latest videos, author stats on each
 *   x          apidojo/tweet-scraper             latest tweets, author stats on each
 *   linkedin   harvestapi/linkedin-profile-scraper + harvestapi/linkedin-profile-posts
 */

import fs from "node:fs/promises";
import path from "node:path";
import { ApifyError, runActor } from "./apify";
import { PLATFORM_META, type SocialPlatform, type SocialPost, type SocialProfile } from "./types";

type Raw = Record<string, unknown>;

export class ScrapeError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
  }
}

// ---------- small readers for untyped actor output ----------

const obj = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Non-negative count, or null. Instagram reports hidden like counts as -1. */
const count = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
const day = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const label = (v: unknown): string => {
  const line = (str(v) ?? "").split("\n").find((l) => l.trim()) ?? "";
  const clean = line.replace(/\s+/g, " ").trim();
  return clean.length > 80 ? `${clean.slice(0, 77)}…` : clean || "(no caption)";
};
const newestFirst = (posts: SocialPost[]) =>
  [...posts].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

function profile(
  platform: SocialPlatform,
  handle: string,
  fields: Omit<SocialProfile, "platform" | "handle" | "url" | "fetched_at" | "source"> & { url?: string | null },
): SocialProfile {
  const { url, ...rest } = fields;
  return {
    platform,
    handle,
    url: url ?? PLATFORM_META[platform].urlFor(handle),
    ...rest,
    posts: newestFirst(rest.posts),
    fetched_at: new Date().toISOString(),
    source: "apify",
  };
}

// ---------- platforms ----------

async function instagram(handle: string): Promise<SocialProfile> {
  // The profile actor no longer returns view counts, so Reels (with plays) come from a second actor.
  const [details, reels] = await Promise.allSettled([
    runActor("apify/instagram-profile-scraper", { usernames: [handle] }, { maxItems: 1 }),
    runActor("apify/instagram-reel-scraper", { username: [handle], resultsLimit: 20 }, { maxItems: 20 }),
  ]);
  if (details.status === "rejected") throw details.reason;
  const item = details.value[0];
  if (!item || item.error || !item.username) throw new ScrapeError(`Couldn't find @${handle} on Instagram.`);
  if (item.private) throw new ScrapeError(`@${handle} is private. Switch it to public, or upload Insights screenshots.`);

  const toPost = (r: Raw): SocialPost => ({
    date: day(r.timestamp),
    label: label(r.caption),
    url: str(r.url) ?? (str(r.shortCode) ? `https://www.instagram.com/p/${r.shortCode}/` : null),
    views: count(r.videoPlayCount) ?? count(r.videoViewCount),
    likes: count(r.likesCount),
    comments: count(r.commentsCount),
    shares: count(r.sharesCount),
    reposts: null,
    sponsored: Boolean(r.isSponsored || r.paidPartnership),
    pinned: Boolean(r.isPinned),
  });
  // Merge by shortcode; the Reel version wins because it carries views.
  const byCode = new Map<string, SocialPost>();
  for (const p of Array.isArray(item.latestPosts) ? item.latestPosts : []) {
    const r = obj(p);
    byCode.set(String(r.shortCode ?? r.id ?? byCode.size), toPost(r));
  }
  for (const r of reels.status === "fulfilled" ? reels.value : []) {
    if (r.error) continue;
    byCode.set(String(r.shortCode ?? r.id ?? `reel-${byCode.size}`), toPost(r));
  }
  const posts = [...byCode.values()];

  return profile("instagram", String(item.username), {
    url: str(item.url),
    name: str(item.fullName),
    bio: str(item.biography),
    followers: count(item.followersCount) ?? 0,
    following: count(item.followsCount),
    post_count: count(item.postsCount),
    verified: Boolean(item.verified),
    posts,
  });
}

async function tiktok(handle: string): Promise<SocialProfile> {
  const items = await runActor(
    "clockworks/tiktok-scraper",
    {
      profiles: [handle],
      profileScrapeSections: ["videos"],
      profileSorting: "latest",
      resultsPerPage: 30,
      excludePinnedPosts: false,
      shouldDownloadVideos: false,
      shouldDownloadCovers: false,
      shouldDownloadAvatars: false,
      shouldDownloadSlideshowImages: false,
      shouldDownloadMusicCovers: false,
    },
    { maxItems: 30 },
  );
  const videos = items.filter((i) => !i.error && i.authorMeta);
  if (videos.length === 0) throw new ScrapeError(`Couldn't find public videos for @${handle} on TikTok.`);

  const author = obj(videos[0].authorMeta);
  const posts = videos.map(
    (v): SocialPost => ({
      date: day(v.createTimeISO ?? v.createTime),
      label: label(v.text),
      url: str(v.webVideoUrl),
      views: count(v.playCount),
      likes: count(v.diggCount),
      comments: count(v.commentCount),
      shares: count(v.shareCount),
      reposts: count(v.repostCount),
      sponsored: Boolean(v.isSponsored || v.isAd),
      pinned: Boolean(v.isPinned),
    }),
  );

  return profile("tiktok", str(author.name) ?? handle, {
    url: str(author.profileUrl),
    name: str(author.nickName),
    bio: str(author.signature),
    followers: count(author.fans) ?? 0,
    following: count(author.following),
    post_count: count(author.video),
    verified: Boolean(author.verified),
    posts,
  });
}

async function x(handle: string): Promise<SocialProfile> {
  const items = await runActor(
    "apidojo/tweet-scraper",
    { twitterHandles: [handle], sort: "Latest", maxItems: 50 },
    { maxItems: 50, timeoutSecs: 150 },
  );
  const tweets = items.filter((t) => t.type === "tweet" || (t.id && t.author));
  const own = tweets.filter(
    (t) => String(obj(t.author).userName ?? "").toLowerCase() === handle.toLowerCase(),
  );
  const first = own[0] ?? tweets[0];
  if (!first) throw new ScrapeError(`Couldn't find recent posts from @${handle} on X.`);

  const author = obj(first.author);
  const posts = own
    .filter((t) => !t.isRetweet && !t.isReply)
    .map(
      (t): SocialPost => ({
        date: day(t.createdAt),
        label: label(t.text),
        url: str(t.url),
        views: count(t.viewCount),
        likes: count(t.likeCount),
        comments: count(t.replyCount),
        shares: null,
        reposts: (count(t.retweetCount) ?? 0) + (count(t.quoteCount) ?? 0),
        sponsored: false,
        pinned: Boolean(t.isPinned),
      }),
    );

  return profile("x", str(author.userName) ?? handle, {
    url: str(author.url),
    name: str(author.name),
    bio: str(author.description),
    followers: count(author.followers) ?? 0,
    following: count(author.following),
    post_count: count(author.statusesCount),
    verified: Boolean(author.isBlueVerified || author.isVerified),
    posts,
  });
}

async function linkedin(handle: string): Promise<SocialProfile> {
  const url = PLATFORM_META.linkedin.urlFor(handle);
  const [details, recent] = await Promise.allSettled([
    runActor(
      "harvestapi/linkedin-profile-scraper",
      { publicIdentifiers: [handle], profileScraperMode: "Profile details no email ($4 per 1k)" },
      { maxItems: 1 },
    ),
    runActor(
      "harvestapi/linkedin-profile-posts",
      { targetUrls: [url], maxPosts: 20, includeReposts: false, includeQuotePosts: true },
      { maxItems: 20 },
    ),
  ]);
  if (details.status === "rejected") throw details.reason;

  const item = details.value[0];
  if (!item || item.error || !(item.publicIdentifier || item.firstName)) {
    throw new ScrapeError(`Couldn't find linkedin.com/in/${handle}.`);
  }

  // LinkedIn doesn't show impressions publicly, so views stay null.
  const posts = (recent.status === "fulfilled" ? recent.value : [])
    .filter((p) => p.type === undefined || p.type === "post")
    .map((p): SocialPost => {
      const e = obj(p.engagement);
      return {
        date: day(obj(p.postedAt).timestamp ?? obj(p.postedAt).date),
        label: label(p.content),
        url: str(p.linkedinUrl),
        views: null,
        likes: count(e.likes),
        comments: count(e.comments),
        shares: count(e.shares),
        reposts: null,
        sponsored: false,
        pinned: false,
      };
    });

  const name = [str(item.firstName), str(item.lastName)].filter(Boolean).join(" ") || null;
  return profile("linkedin", str(item.publicIdentifier) ?? handle, {
    url: str(item.linkedinUrl) ?? url,
    name,
    bio: str(item.headline) ?? str(item.about),
    followers: count(item.followerCount) ?? count(item.connectionsCount) ?? 0,
    following: null,
    post_count: null,
    verified: Boolean(item.verified),
    posts,
  });
}

/** GitHub's public REST API: free, no Apify. GITHUB_TOKEN (optional) lifts the 60 requests/hour limit. */
async function github(handle: string): Promise<SocialProfile> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "first-dollar-app",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const get = async (url: string) => {
    const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) throw new ScrapeError(`Couldn't find github.com/${handle}.`);
    if (res.status === 403 || res.status === 429) throw new ScrapeError("GitHub is rate limiting us. Try again in a few minutes.", 429);
    if (!res.ok) throw new ScrapeError(`GitHub returned ${res.status}.`, 502);
    return res.json() as Promise<unknown>;
  };

  const user = obj(await get(`https://api.github.com/users/${encodeURIComponent(handle)}`));
  const repos = await get(
    `https://api.github.com/users/${encodeURIComponent(handle)}/repos?sort=pushed&per_page=30&type=owner`,
  );

  // Own repos only; a repo's stars stand in for likes and forks for shares.
  const posts = (Array.isArray(repos) ? repos : [])
    .map(obj)
    .filter((r) => !r.fork && !r.archived)
    .map(
      (r): SocialPost => ({
        date: day(r.pushed_at),
        label: label([r.name, r.description].filter(Boolean).join(": ")),
        url: str(r.html_url),
        views: null,
        likes: count(r.stargazers_count),
        comments: null,
        shares: count(r.forks_count),
        reposts: null,
        sponsored: false,
        pinned: false,
      }),
    );

  return {
    ...profile("github", str(user.login) ?? handle, {
      url: str(user.html_url),
      name: str(user.name),
      bio: str(user.bio),
      followers: count(user.followers) ?? 0,
      following: count(user.following),
      post_count: count(user.public_repos),
      verified: false,
      posts,
    }),
    source: "api",
  };
}

const SCRAPERS: Record<SocialPlatform, (handle: string) => Promise<SocialProfile>> = {
  instagram,
  tiktok,
  x,
  linkedin,
  github,
};

// ---------- cache ----------

// Apify runs cost money, so every result is kept on disk and reused until the
// file is deleted (platform/.cache/socials/). Never re-scrapes on its own.
const CACHE_DIR = path.join(process.cwd(), ".cache", "socials");
const inflight: Map<string, Promise<SocialProfile>> = ((
  globalThis as { __socialInflight?: Map<string, Promise<SocialProfile>> }
).__socialInflight ??= new Map());

const cacheFile = (platform: SocialPlatform, handle: string) =>
  path.join(CACHE_DIR, `${platform}__${handle.toLowerCase().replace(/[^a-z0-9._-]/g, "_")}.json`);

async function readCache(file: string): Promise<SocialProfile | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as SocialProfile;
  } catch {
    return null;
  }
}

export async function scrapeSocial(platform: SocialPlatform, handle: string): Promise<SocialProfile> {
  const file = cacheFile(platform, handle);
  const cached = await readCache(file);
  if (cached) return cached;

  const running = inflight.get(file);
  if (running) return running;

  const job = SCRAPERS[platform](handle)
    .then(async (result) => {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      await fs.writeFile(file, JSON.stringify(result, null, 2));
      return result;
    })
    .finally(() => inflight.delete(file));
  inflight.set(file, job);
  return job;
}

export { ApifyError };
