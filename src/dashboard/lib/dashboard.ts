import type { Video, VideoSnapshot } from "@/generated/prisma/client";
import type {
  CampaignDashboard,
  DataSource,
  InfluencerRow,
  SourcedNumber,
  TargetCard,
  TargetMetric,
  VideoSummary,
  WaveSummary,
} from "@/lib/contracts";
import { getCampaign, TARGET_METRICS } from "@/lib/campaigns";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";
import { db } from "@/lib/db";
import { calculateExtraStreamsSoFar, countElapsedDays } from "@/lib/domain/lift";
import { calculateTargetStatus } from "@/lib/domain/targetStatus";
import { calculateTimeElapsedRatio } from "@/lib/domain/timeElapsed";
import { combineSources, findStreamSource } from "@/lib/sources";

type VideoWithLatestSnapshot = Video & { snapshots: VideoSnapshot[] };

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function sourced(value: number | null, source: DataSource): SourcedNumber {
  return { value, source };
}

/** TikTok gives lifetime totals, so the latest snapshot is the current number. No snapshot yet = no data (null), not 0. */
function toVideoSummary(video: VideoWithLatestSnapshot): VideoSummary {
  const latest = video.snapshots[0];
  const source = latest?.source ?? video.source;
  return {
    id: video.id,
    shareUrl: video.shareUrl,
    description: video.description,
    postedAt: video.postedAt.toISOString(),
    views: sourced(latest?.views ?? null, source),
    likes: sourced(latest?.likes ?? null, source),
    comments: sourced(latest?.comments ?? null, source),
    shares: sourced(latest?.shares ?? null, source),
  };
}

async function loadVideos(campaignId: string, start: Date, until: Date): Promise<VideoWithLatestSnapshot[]> {
  return db.video.findMany({
    where: { campaignId, postedAt: { gte: start, lt: until } },
    include: { snapshots: { where: { capturedAt: { gte: start, lt: until } }, orderBy: { capturedAt: "desc" }, take: 1 } },
    orderBy: { postedAt: "asc" },
  });
}

async function loadInfluencerRows(campaignId: string, videos: VideoWithLatestSnapshot[]): Promise<InfluencerRow[]> {
  const invites = await db.campaignInfluencer.findMany({
    where: { campaignId },
    include: { influencer: true },
    orderBy: [{ status: "desc" }, { invitedAt: "asc" }],
  });
  return invites.map((invite) => ({
    influencerId: invite.influencerId,
    displayName: invite.influencer.displayName,
    email: invite.influencer.email,
    status: invite.status,
    videos: videos.filter((video) => video.influencerId === invite.influencerId).map(toVideoSummary),
  }));
}

function sumCampaignViews(videos: VideoWithLatestSnapshot[]): SourcedNumber {
  const latest = videos.map((video) => video.snapshots[0]).filter((snapshot) => snapshot !== undefined);
  if (latest.length === 0) return sourced(null, "tiktok");
  const total = latest.reduce((sum, snapshot) => sum + snapshot.views, 0);
  return sourced(total, combineSources(latest.map((snapshot) => snapshot.source), "tiktok"));
}

/** TikTok creates of the campaign sound from the start day to today (or the last campaign day). Days without a row are skipped, never counted as 0. */
async function sumSoundCreates(songId: string, start: Date, durationDays: number, now: Date): Promise<SourcedNumber> {
  if (now < start) return sourced(null, "chartex");
  const campaignLastDay = new Date(start.getTime() + (durationDays - 1) * MS_PER_DAY);
  const rows = await db.dailySoundUsage.findMany({
    where: { songId, platform: "tiktok", date: { gte: start, lte: now < campaignLastDay ? now : campaignLastDay } },
    select: { creates: true, source: true },
  });
  if (rows.length === 0) return sourced(null, "chartex");
  const total = rows.reduce((sum, row) => sum + row.creates, 0);
  return sourced(total, combineSources(rows.map((row) => row.source), "chartex"));
}

async function estimateExtraStreams(campaignId: string, elapsedDays: number, streamSource: DataSource): Promise<SourcedNumber> {
  const lift = await db.liftEstimate.findFirst({ where: { campaignId }, orderBy: { computedAt: "desc" } });
  if (!lift) return sourced(null, streamSource);
  return sourced(calculateExtraStreamsSoFar(lift.extraStreamsPerDay, elapsedDays), streamSource);
}

async function loadWaves(campaignId: string): Promise<WaveSummary[]> {
  const waves = await db.wave.findMany({ where: { campaignId }, include: { timingCheck: true }, orderBy: { date: "asc" } });
  return waves.map((wave) => ({ date: toIsoDate(wave.date), size: wave.size, timing: wave.timingCheck?.result ?? null }));
}

function toTargetCard(metric: TargetMetric, goal: number, current: SourcedNumber): TargetCard {
  return { metric, goal, current, status: calculateTargetStatus(goal, current.value) };
}

export async function getCampaignDashboard(ownerId: string, campaignId: string, now: Date): Promise<CampaignDashboard> {
  const campaign = await getCampaign(ownerId, campaignId);
  const stored = await db.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    select: { songId: true, start: true, durationDays: true, isSeeded: true, targets: true },
  });
  const live = stored.isSeeded ? null : await runCloudCampaignAnalysis(campaignId, now);
  const elapsedDays = countElapsedDays(stored.start, stored.durationDays, now);
  const until = new Date(Math.min(now.getTime() + 1, stored.start.getTime() + stored.durationDays * MS_PER_DAY));
  const videos = await loadVideos(campaignId, stored.start, until);
  const influencers = await loadInfluencerRows(campaignId, videos);
  const streamSource = await findStreamSource(stored.songId, stored.isSeeded);

  const joined = influencers.filter((row) => row.status === "joined").length;
  const currents: Record<TargetMetric, SourcedNumber> = {
    influencers_joined: sourced(joined, stored.isSeeded || live?.socialSource === "simulated" ? "simulated" : "tiktok"),
    campaign_views: live ? sourced(live.views, live.socialSource) : sumCampaignViews(videos),
    sound_creates: await sumSoundCreates(stored.songId, stored.start, stored.durationDays, now),
    extra_streams: live ? sourced(live.total, live.streamSource ?? streamSource) : await estimateExtraStreams(campaignId, elapsedDays, streamSource),
  };
  const timeElapsedRatio = calculateTimeElapsedRatio(stored.start, stored.durationDays, now);

  return {
    campaign,
    analysisStatus: live?.status,
    influencers,
    targets: [...stored.targets]
      .sort((a, b) => TARGET_METRICS.indexOf(a.metric) - TARGET_METRICS.indexOf(b.metric))
      .map((target) => toTargetCard(target.metric, target.goal, currents[target.metric])),
    waves: await loadWaves(campaignId),
    timeElapsedRatio,
    isFinished: timeElapsedRatio >= 1,
  };
}
