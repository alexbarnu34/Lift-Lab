import { randomBytes } from "node:crypto";
import type { Campaign, Song } from "@/generated/prisma/client";
import type {
  AnalysisStatus,
  CampaignDetail,
  CampaignListItem,
  CatalogSongItem,
  CreateCampaignRequest,
  CreateCampaignResponse,
  SessionUser,
  TargetMetric,
} from "@/lib/contracts";
import { db } from "@/lib/db";
import type { InviteMailer } from "@/lib/email";
import { InvalidRequestError, NotFoundError } from "@/lib/errors";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";

export const TARGET_METRICS: TargetMetric[] = ["influencers_joined", "campaign_views", "sound_creates", "extra_streams"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_DURATION_DAYS = 365;

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toListItem(campaign: Campaign & { song: Song }): CampaignListItem {
  return {
    id: campaign.id,
    title: campaign.title,
    songTitle: campaign.song.title,
    artist: campaign.song.artist,
    start: toIsoDate(campaign.start),
    durationDays: campaign.durationDays,
    isSeeded: campaign.isSeeded,
  };
}

export async function listCampaigns(ownerId: string): Promise<CampaignListItem[]> {
  const campaigns = await db.campaign.findMany({
    where: { ownerId },
    include: { song: true },
    orderBy: { start: "desc" },
  });
  return campaigns.map(toListItem);
}

/** Scoped to the owner: another label's campaign id answers "not found", not "forbidden", so ids don't leak. */
export async function getCampaign(ownerId: string, campaignId: string): Promise<CampaignDetail> {
  const campaign = await db.campaign.findFirst({ where: { id: campaignId, ownerId }, include: { song: true } });
  if (!campaign) throw new NotFoundError("Campaign not found");
  return { ...toListItem(campaign), hashtag: campaign.hashtag };
}

function normalizeEmails(emails: string[]): string[] {
  const normalized = [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
  const invalid = normalized.filter((email) => !EMAIL_PATTERN.test(email));
  if (invalid.length > 0) throw new InvalidRequestError(`Invalid email: ${invalid.join(", ")}`);
  return normalized;
}

function parseStartDate(start: string): Date {
  const date = new Date(`${start}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(date.getTime()) || toIsoDate(date) !== start) {
    throw new InvalidRequestError("start must be a date like 2026-12-12");
  }
  return date;
}

function validateCreateRequest(request: CreateCampaignRequest): void {
  if (!request || typeof request.title !== "string" || typeof request.songTitle !== "string" ||
      typeof request.artist !== "string" || typeof request.start !== "string" ||
      (request.songId !== undefined && (typeof request.songId !== "string" || !request.songId.trim())) ||
      !Array.isArray(request.targets) || !request.targets.every(t => t && Number.isFinite(t.goal)) ||
      (request.influencerEmails !== undefined && (!Array.isArray(request.influencerEmails) ||
        !request.influencerEmails.every(email => typeof email === "string")))) {
    throw new InvalidRequestError("Invalid campaign fields");
  }
  if (!request.title.trim()) throw new InvalidRequestError("title is required");
  if (!request.songTitle?.trim() || !request.artist?.trim()) throw new InvalidRequestError("song and artist are required");
  if (!Number.isInteger(request.durationDays) || request.durationDays < 1 || request.durationDays > MAX_DURATION_DAYS) {
    throw new InvalidRequestError(`durationDays must be a whole number between 1 and ${MAX_DURATION_DAYS}`);
  }
  const metrics = (request.targets ?? []).map((target) => target.metric);
  const hasEachMetricOnce = metrics.length === TARGET_METRICS.length && TARGET_METRICS.every((m) => metrics.includes(m));
  if (!hasEachMetricOnce) throw new InvalidRequestError(`targets must hold exactly one goal for each of: ${TARGET_METRICS.join(", ")}`);
  if (request.targets.some((target) => !(target.goal > 0))) throw new InvalidRequestError("every target goal must be above 0");
}

/** Unique per campaign so the TikTok import can filter an influencer's videos by it. */
function buildHashtag(title: string): string {
  const slug = title.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "").slice(0, 16) || "campaign";
  return `#liftlab${slug}${randomBytes(2).toString("hex")}`;
}

function createInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function createCampaign(
  owner: Pick<SessionUser, "id" | "labelName">,
  request: CreateCampaignRequest,
  appBaseUrl: string,
  mailer: InviteMailer,
): Promise<CreateCampaignResponse> {
  const ownerId = owner.id;
  validateCreateRequest(request);
  const start = parseStartDate(request.start);
  const emails = normalizeEmails(request.influencerEmails ?? []);
  const songTitle = request.songTitle.trim();
  const artist = request.artist.trim();

  const { campaign, invites } = await db.$transaction(async (tx) => {
    const matches = await tx.song.findMany({
      where: {
        id: request.songId, spotifyId: { not: null },
        title: { equals: songTitle, mode: "insensitive" },
        artist: { equals: artist, mode: "insensitive" },
        countryDaily: { some: { source: { in: ["kworb", "spotify_charts", "kaggle", "chartex"] }, spotifyStreams: { gt: 0 } } },
      },
      take: 2,
    });
    if (matches.length > 1 || (request.songId && !matches.length)) {
      throw new InvalidRequestError("Select the exact artist and recording from the catalog");
    }
    // A genuinely new release can still be tracked. Never attach a partial match's history.
    const song = matches[0] ?? await tx.song.create({ data: { title: songTitle, artist } });
    const campaign = await tx.campaign.create({
      data: {
        ownerId,
        songId: song.id,
        title: request.title.trim(),
        hashtag: buildHashtag(request.title),
        start,
        durationDays: request.durationDays,
        targets: { create: request.targets.map(({ metric, goal }) => ({ metric, goal })) },
      },
    });
    const invites = [];
    for (const email of emails) {
      const influencer = await tx.influencer.upsert({ where: { email }, update: {}, create: { email } });
      const inviteToken = createInviteToken();
      await tx.campaignInfluencer.create({ data: { campaignId: campaign.id, influencerId: influencer.id, inviteToken } });
      invites.push({ email, inviteToken });
    }
    return { campaign, invites };
  });

  const links = invites.map(({ email, inviteToken }) => ({ email, url: `${appBaseUrl}/invite/${inviteToken}` }));
  // After the commit on purpose: an email failure must not undo the campaign.
  const emailed = await mailer.send(
    links.map((link) => ({
      to: link.email,
      inviteUrl: link.url,
      campaignTitle: campaign.title,
      songTitle,
      artist,
      labelName: owner.labelName,
    })),
  );
  // The campaign is already committed. A retry of analysis must not duplicate invites.
  let analysisStatus: AnalysisStatus = "failed";
  try {
    analysisStatus = (await runCloudCampaignAnalysis(campaign.id)).status;
  } catch (error) {
    console.error("Campaign analysis failed", campaign.id, error instanceof Error ? error.name : "unknown");
  }
  return {
    analysisStatus,
    campaignId: campaign.id,
    hashtag: campaign.hashtag,
    inviteLinks: links.map((link) => ({ ...link, emailSent: emailed.has(link.email) })),
  };
}

export async function searchCatalogSongs(query?: string, limit = 30): Promise<CatalogSongItem[]> {
  const q = query?.trim();
  const songs = await db.song.findMany({
    where: {
      spotifyId: { not: null },
      countryDaily: { some: { source: { in: ["kworb", "spotify_charts", "kaggle", "chartex"] }, spotifyStreams: { gt: 0 } } },
      OR: q ? [
        { title: { contains: q, mode: "insensitive" } },
        { artist: { contains: q, mode: "insensitive" } },
      ] : undefined,
    },
    include: {
      keywords: { where: { source: "youtube_autocomplete", countryCode: "RO" }, orderBy: { rank: "asc" }, take: 6 },
      countryDaily: { where: { source: { in: ["kworb", "spotify_charts", "kaggle", "chartex"] }, spotifyStreams: { gt: 0 } },
        select: { countryCode: true, date: true }, orderBy: { date: "asc" } },
    },
    orderBy: [{ artist: "asc" }, { title: "asc" }],
    take: Math.min(100, Math.max(1, limit)),
  });
  return songs.map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    spotifyId: s.spotifyId,
    countries: [...new Set(s.countryDaily.map(c => c.countryCode))].sort(),
    coverage: [...new Set(s.countryDaily.map(c => c.countryCode))].sort().map(countryCode => {
      const days = s.countryDaily.filter(c => c.countryCode === countryCode);
      return { countryCode, firstDay: toIsoDate(days[0].date), lastDay: toIsoDate(days.at(-1)!.date), observedDays: days.length };
    }),
    keywordSource: s.keywords.length ? "youtube_autocomplete" : null,
    keywords: s.keywords.map((k) => k.keyword),
  }));
}
