/**
 * Turns pulled social accounts into the model's `audience` block
 * (model/schema.md, schema_version 2). The model reads one platform, so the
 * primary account is the one with the most reach; every account is still kept
 * on the profile under `socials` for the app to show.
 */

import type { Audience } from "@/lib/profile/types";
import type { SocialPost, SocialProfile } from "./types";

/** Posts younger than this haven't settled their view count yet. */
const IMMATURE_DAYS = 3;
const DAY_MS = 86_400_000;

export type SocialStats = {
  followers: number;
  /** Posts with a public view count. */
  posts_with_views: number;
  avg_views: number | null;
  median_views: number | null;
  /** (likes + comments) per follower per post, as a fraction. */
  engagement_rate: number | null;
  posts_last_90_days: number;
};

const ageDays = (date: string | null, now: number) =>
  date ? (now - new Date(`${date}T12:00:00Z`).getTime()) / DAY_MS : Infinity;

export function socialStats(p: SocialProfile, now = Date.now()): SocialStats {
  const organic = p.posts.filter((x) => !x.sponsored);
  const views = organic
    .filter((x) => x.views != null && x.views > 0 && ageDays(x.date, now) >= IMMATURE_DAYS)
    .map((x) => x.views!)
    .sort((a, b) => a - b);
  const avg = views.length ? views.reduce((a, b) => a + b, 0) / views.length : null;
  const median = views.length ? views[Math.floor((views.length - 1) / 2)] : null;

  const engaged = organic.filter((x) => x.likes != null || x.comments != null);
  const engagement =
    p.followers > 0 && engaged.length
      ? engaged.reduce((s, x) => s + (x.likes ?? 0) + (x.comments ?? 0), 0) / engaged.length / p.followers
      : null;

  return {
    followers: p.followers,
    posts_with_views: views.length,
    avg_views: avg == null ? null : Math.round(avg),
    median_views: median,
    engagement_rate: engagement == null ? null : Math.round(engagement * 1_000_000) / 1_000_000,
    posts_last_90_days: p.posts.filter((x) => ageDays(x.date, now) <= 90).length,
  };
}

/** The account the model should read: most typical views, then most followers. */
export function primarySocial(profiles: SocialProfile[]): SocialProfile | undefined {
  return [...profiles].sort((a, b) => {
    const va = socialStats(a).median_views ?? -1;
    const vb = socialStats(b).median_views ?? -1;
    return vb - va || b.followers - a.followers;
  })[0];
}

function modelPost(post: SocialPost, now: number) {
  const tags = ageDays(post.date, now) < IMMATURE_DAYS ? ["immature"] : [];
  return {
    ...(post.date ? { date: post.date } : {}),
    label: post.label,
    views: post.views!,
    ...(post.likes != null ? { likes: post.likes } : {}),
    ...(post.comments != null ? { comments: post.comments } : {}),
    ...(post.reposts != null ? { reposts: post.reposts } : {}),
    ...(post.shares != null ? { shares: post.shares } : {}),
    sponsored: post.sponsored,
    tags,
  };
}

/**
 * The model's audience block from the primary account. Keeps any fields the
 * creator already has (segments, countries from Insights) and overwrites only
 * what the scrape measures.
 */
export function toAudience(profiles: SocialProfile[], existing?: Audience, now = Date.now()): Audience | undefined {
  const primary = primarySocial(profiles);
  if (!primary) return existing;
  const stats = socialStats(primary, now);
  const samePlatform = existing?.platform === primary.platform;

  return {
    ...(samePlatform ? existing : {}),
    platform: primary.platform,
    followers: primary.followers,
    avg_views_per_post: stats.avg_views,
    posts_last_90_days: stats.posts_last_90_days,
    engagement_rate: stats.engagement_rate,
    posts: primary.posts.filter((p) => p.views != null).map((p) => modelPost(p, now)),
  };
}
