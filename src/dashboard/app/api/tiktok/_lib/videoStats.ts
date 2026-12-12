import { db } from "@/lib/db";
import type { TikTokVideo } from "./tiktokClient";

/**
 * Owner: Job 4. Keeps the influencer's videos that carry the campaign hashtag and stores their stats
 * (Video + VideoSnapshot, source = tiktok). Only metadata and counts: never the media itself.
 */

/** True when the text contains the hashtag as a whole tag: #liftlab does not match #liftlab2. */
export function carriesHashtag(text: string, hashtag: string): boolean {
  const tag = hashtag.replace(/^#/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`#${tag}(?![\\p{L}\\p{N}_])`, "iu").test(text);
}

export function selectCampaignVideos(videos: TikTokVideo[], hashtag: string): TikTokVideo[] {
  return videos.filter((video) => carriesHashtag(video.description, hashtag));
}

export async function saveVideoStats(
  campaignId: string,
  influencerId: string,
  videos: TikTokVideo[],
  capturedAt: Date,
): Promise<void> {
  for (const video of videos) {
    const stored = await db.video.upsert({
      where: { tiktokVideoId: video.id },
      create: {
        tiktokVideoId: video.id,
        influencerId,
        campaignId,
        postedAt: video.createTime,
        shareUrl: video.shareUrl,
        description: video.description,
        linkedBy: "hashtag",
        source: "tiktok",
      },
      update: { shareUrl: video.shareUrl, description: video.description },
    });
    // TikTok gives lifetime totals: each snapshot is the state at capturedAt, growth = difference between snapshots.
    await db.videoSnapshot.create({
      data: {
        videoId: stored.id,
        capturedAt,
        views: video.views,
        likes: video.likes,
        comments: video.comments,
        shares: video.shares,
        source: "tiktok",
      },
    });
  }
}
