import { createHash, randomBytes } from "node:crypto";
import { scrapeSocial } from "@/lib/socials/scrape";
import { PLATFORM_META, type SocialPlatform, type SocialPost, type SocialProfile } from "@/lib/socials/types";

/**
 * "Connect" = the creator signs in on the platform (OAuth) and we read their own account. No typing.
 * Each platform needs its own developer app; keys live in platform/.env.local (see .env.example).
 * After sign-in we also try the public scraper for recent posts, and fall back to what the
 * platform's API returned when the scraper isn't set up.
 */

type Token = { access_token: string; [k: string]: unknown };

type Provider = {
  id: [string, string]; // env names: client id, client secret
  authorize: string;
  token: string;
  scope: string;
  /** TikTok calls the client id "client_key". */
  idParam?: string;
  pkce?: boolean;
  /** X wants the client credentials as HTTP Basic, everyone else in the form body. */
  basicAuth?: boolean;
  profile: (token: Token) => Promise<SocialProfile>;
};

const now = () => new Date().toISOString();
const day = (t: string | number | null | undefined) =>
  t == null ? null : new Date(typeof t === "number" ? t * 1000 : t).toISOString().slice(0, 10);

async function getJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
  return body as T;
}

const bearer = (t: Token) => ({ headers: { Authorization: `Bearer ${t.access_token}` } });

/** Prefer the scraper's richer read (views on recent posts); keep the signed-in numbers if it fails. */
async function enrich(base: SocialProfile): Promise<SocialProfile> {
  try {
    const scraped = await scrapeSocial(base.platform, base.handle);
    return { ...scraped, followers: base.followers || scraped.followers };
  } catch {
    return base;
  }
}

const post = (p: Partial<SocialPost> & { label: string }): SocialPost => ({
  date: null,
  url: null,
  views: null,
  likes: null,
  comments: null,
  shares: null,
  reposts: null,
  sponsored: false,
  pinned: false,
  ...p,
});

export const PROVIDERS: Record<SocialPlatform, Provider> = {
  instagram: {
    // Instagram API with Instagram Login (Business/Creator accounts).
    id: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"],
    authorize: "https://www.instagram.com/oauth/authorize",
    token: "https://api.instagram.com/oauth/access_token",
    scope: "instagram_business_basic",
    profile: async (t) => {
      const q = `access_token=${encodeURIComponent(t.access_token)}`;
      const me = await getJson<{ username: string; name?: string; biography?: string; followers_count?: number; follows_count?: number; media_count?: number }>(
        `https://graph.instagram.com/me?fields=user_id,username,name,biography,followers_count,follows_count,media_count&${q}`,
      );
      const media = await getJson<{ data?: { caption?: string; like_count?: number; comments_count?: number; timestamp?: string; permalink?: string }[] }>(
        `https://graph.instagram.com/me/media?fields=caption,like_count,comments_count,timestamp,permalink&limit=25&${q}`,
      ).catch(() => ({ data: [] }));
      const base: SocialProfile = {
        platform: "instagram",
        handle: me.username,
        url: PLATFORM_META.instagram.urlFor(me.username),
        name: me.name ?? null,
        bio: me.biography ?? null,
        followers: me.followers_count ?? 0,
        following: me.follows_count ?? null,
        post_count: me.media_count ?? null,
        verified: false,
        posts: (media.data ?? []).map((m) =>
          post({ label: (m.caption ?? "Post").slice(0, 120), date: day(m.timestamp), url: m.permalink ?? null, likes: m.like_count ?? null, comments: m.comments_count ?? null }),
        ),
        fetched_at: now(),
        source: "oauth",
      };
      return enrich(base);
    },
  },
  tiktok: {
    id: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
    idParam: "client_key",
    authorize: "https://www.tiktok.com/v2/auth/authorize/",
    token: "https://open.tiktokapis.com/v2/oauth/token/",
    scope: "user.info.basic,user.info.profile,user.info.stats,video.list",
    profile: async (t) => {
      const { data } = await getJson<{ data: { user: { username?: string; display_name?: string; bio_description?: string; follower_count?: number; following_count?: number; video_count?: number; is_verified?: boolean; open_id: string } } }>(
        "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,bio_description,follower_count,following_count,video_count,is_verified",
        bearer(t),
      );
      const u = data.user;
      const videos = await getJson<{ data?: { videos?: { title?: string; video_description?: string; create_time?: number; view_count?: number; like_count?: number; comment_count?: number; share_count?: number; share_url?: string }[] } }>(
        "https://open.tiktokapis.com/v2/video/list/?fields=title,video_description,create_time,view_count,like_count,comment_count,share_count,share_url",
        { method: "POST", headers: { ...bearer(t).headers, "Content-Type": "application/json" }, body: JSON.stringify({ max_count: 20 }) },
      ).catch(() => ({ data: { videos: [] } }));
      const handle = u.username ?? u.open_id;
      const base: SocialProfile = {
        platform: "tiktok",
        handle,
        url: PLATFORM_META.tiktok.urlFor(handle),
        name: u.display_name ?? null,
        bio: u.bio_description ?? null,
        followers: u.follower_count ?? 0,
        following: u.following_count ?? null,
        post_count: u.video_count ?? null,
        verified: Boolean(u.is_verified),
        posts: (videos.data?.videos ?? []).map((v) =>
          post({
            label: (v.title || v.video_description || "Video").slice(0, 120),
            date: day(v.create_time),
            url: v.share_url ?? null,
            views: v.view_count ?? null,
            likes: v.like_count ?? null,
            comments: v.comment_count ?? null,
            shares: v.share_count ?? null,
          }),
        ),
        fetched_at: now(),
        source: "oauth",
      };
      return base.posts.length ? base : enrich(base);
    },
  },
  x: {
    id: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
    authorize: "https://x.com/i/oauth2/authorize",
    token: "https://api.x.com/2/oauth2/token",
    scope: "users.read tweet.read",
    pkce: true,
    basicAuth: true,
    profile: async (t) => {
      const { data: u } = await getJson<{ data: { id: string; username: string; name?: string; description?: string; verified?: boolean; public_metrics?: { followers_count?: number; following_count?: number; tweet_count?: number } } }>(
        "https://api.x.com/2/users/me?user.fields=description,verified,public_metrics",
        bearer(t),
      );
      const tweets = await getJson<{ data?: { text: string; created_at?: string; id: string; public_metrics?: { impression_count?: number; like_count?: number; reply_count?: number; retweet_count?: number } }[] }>(
        `https://api.x.com/2/users/${u.id}/tweets?max_results=20&exclude=retweets,replies&tweet.fields=created_at,public_metrics`,
        bearer(t),
      ).catch(() => ({ data: [] })); // the free API tier may not allow reading posts
      const base: SocialProfile = {
        platform: "x",
        handle: u.username,
        url: PLATFORM_META.x.urlFor(u.username),
        name: u.name ?? null,
        bio: u.description ?? null,
        followers: u.public_metrics?.followers_count ?? 0,
        following: u.public_metrics?.following_count ?? null,
        post_count: u.public_metrics?.tweet_count ?? null,
        verified: Boolean(u.verified),
        posts: (tweets.data ?? []).map((tw) =>
          post({
            label: tw.text.slice(0, 120),
            date: day(tw.created_at),
            url: `https://x.com/${u.username}/status/${tw.id}`,
            views: tw.public_metrics?.impression_count ?? null,
            likes: tw.public_metrics?.like_count ?? null,
            comments: tw.public_metrics?.reply_count ?? null,
            reposts: tw.public_metrics?.retweet_count ?? null,
          }),
        ),
        fetched_at: now(),
        source: "oauth",
      };
      return base.posts.length ? base : enrich(base);
    },
  },
  linkedin: {
    // Sign In with LinkedIn (OpenID Connect): confirms who they are; LinkedIn doesn't share follower numbers here.
    id: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    authorize: "https://www.linkedin.com/oauth/v2/authorization",
    token: "https://www.linkedin.com/oauth/v2/accessToken",
    scope: "openid profile",
    profile: async (t) => {
      const u = await getJson<{ sub: string; name?: string }>("https://api.linkedin.com/v2/userinfo", bearer(t));
      return {
        platform: "linkedin",
        handle: u.sub,
        url: "https://www.linkedin.com/in/me/",
        name: u.name ?? null,
        bio: null,
        followers: 0,
        following: null,
        post_count: null,
        verified: true,
        posts: [],
        fetched_at: now(),
        source: "oauth",
      };
    },
  },
  github: {
    id: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    scope: "read:user",
    profile: async (t) => {
      const u = await getJson<{ login: string; name?: string; bio?: string; followers?: number; following?: number; public_repos?: number }>("https://api.github.com/user", {
        headers: { ...bearer(t).headers, "User-Agent": "FirstDollar" },
      });
      return enrich({
        platform: "github",
        handle: u.login,
        url: PLATFORM_META.github.urlFor(u.login),
        name: u.name ?? null,
        bio: u.bio ?? null,
        followers: u.followers ?? 0,
        following: u.following ?? null,
        post_count: u.public_repos ?? null,
        verified: false,
        posts: [],
        fetched_at: now(),
        source: "oauth",
      });
    },
  },
};

export const configured = (p: SocialPlatform) => PROVIDERS[p].id.every((k) => Boolean(process.env[k]));

/** The origin the creator is on (tunnel or localhost); the redirect must come back to it for the state cookie. */
export function originOf(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export const redirectUri = (origin: string, p: SocialPlatform) => `${origin}/api/connect/${p}/callback`;

const b64url = (b: Buffer) => b.toString("base64url");

export function authorizeUrl(p: SocialPlatform, origin: string) {
  const pr = PROVIDERS[p];
  const state = b64url(randomBytes(24));
  const verifier = pr.pkce ? b64url(randomBytes(32)) : null;
  const url = new URL(pr.authorize);
  url.searchParams.set(pr.idParam ?? "client_id", process.env[pr.id[0]]!);
  url.searchParams.set("redirect_uri", redirectUri(origin, p));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", pr.scope);
  url.searchParams.set("state", state);
  if (verifier) {
    url.searchParams.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
    url.searchParams.set("code_challenge_method", "S256");
  }
  return { url: url.toString(), state, verifier };
}

export async function exchange(p: SocialPlatform, origin: string, code: string, verifier: string | null): Promise<Token> {
  const pr = PROVIDERS[p];
  const [id, secret] = pr.id.map((k) => process.env[k]!);
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin, p) });
  if (!pr.basicAuth) {
    form.set(pr.idParam ?? "client_id", id);
    form.set("client_secret", secret);
  } else {
    form.set("client_id", id);
  }
  if (verifier) form.set("code_verifier", verifier);
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (pr.basicAuth) headers.Authorization = `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
  const t = await getJson<Token>(pr.token, { method: "POST", headers, body: form });
  if (!t.access_token) throw new Error(`no access token from ${p}`);
  return t;
}
