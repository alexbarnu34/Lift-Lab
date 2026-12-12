import type {
  CampaignSummaryForAI,
  DataSource,
  LiftRange,
  TargetCard,
  TargetMetric,
  VerdictView,
  WaveSummary,
} from "@/lib/contracts";
import { calculateTargetStatus } from "@/lib/domain/targetStatus";
import { calculateTimeElapsedRatio } from "@/lib/domain/timeElapsed";
import { db } from "@/lib/db";
import { simulated_summary } from "@/lib/mock/fixtures";

/**
 * Owner: Job 4. Builds the chatbot's context from STORED results only (rows written by Job 3's analysis).
 * The target values mirror src/backend/lift_lab/jobs/export_summary.py; keep the two in step,
 * and with Job 2's dashboard route, so the chatbot and the dashboard show the same numbers.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const METRIC_ORDER: TargetMetric[] = ["influencers_joined", "campaign_views", "sound_creates", "extra_streams"];

export class CampaignNotFoundError extends Error {
  constructor(campaignId: string) {
    super(`Campaign not found: ${campaignId}`);
    this.name = "CampaignNotFoundError";
  }
}

export interface CampaignSummarySource {
  loadSummary(campaignId: string): Promise<CampaignSummaryForAI>;
}

// ---------- the rows the summary is built from (plain shapes, so the builder is testable without a database) ----------
export interface SourcedRow { source: DataSource }
export interface SummaryRows {
  campaign: { title: string; start: Date; durationDays: number; isSeeded: boolean };
  song: { title: string; artist: string };
  targets: { metric: TargetMetric; goal: number }[];
  inviteStatuses: ("invited" | "joined")[];
  /** Latest snapshot of each campaign video taken on or before `asOf`; null when the video has none yet. */
  latestSnapshots: ({ views: number } & SourcedRow | null)[];
  soundCreates: ({ creates: number } & SourcedRow)[]; // TikTok rows inside the campaign window
  streamSources: DataSource[]; // sources of the campaign song's daily streams
  waves: { date: Date; size: number; timing: WaveSummary["timing"] }[];
  latestLift: { extraStreamsPerDay: number; low: number; high: number } | null;
  verdict: {
    kind: VerdictView["kind"];
    computedAt: Date;
    socialSize: string;
    situation: VerdictView["situation"];
    reason: string;
    lift: { extraStreamsPerDay: number; low: number; high: number };
  } | null;
  /** The day the data describes: today for live campaigns, the last stored day for seeded ones. */
  asOf: Date;
}

export function buildCampaignSummary(rows: SummaryRows): CampaignSummaryForAI {
  const fallbackSource: DataSource = rows.campaign.isSeeded ? "simulated" : "tiktok";
  const liftSource = pickSource(rows.streamSources.map((source) => ({ source })), rows.campaign.isSeeded ? "simulated" : "kworb");
  const joined = rows.inviteStatuses.filter((status) => status === "joined").length;
  const invited = rows.inviteStatuses.length - joined;
  const snapshots = rows.latestSnapshots.filter((snapshot) => snapshot !== null);

  const currents: Record<TargetMetric, { value: number | null; source: DataSource }> = {
    influencers_joined: { value: joined, source: fallbackSource },
    campaign_views: {
      value: snapshots.length ? snapshots.reduce((total, s) => total + s.views, 0) : null,
      source: pickSource(snapshots, fallbackSource),
    },
    sound_creates: {
      value: rows.soundCreates.length ? rows.soundCreates.reduce((total, r) => total + r.creates, 0) : null,
      source: pickSource(rows.soundCreates, fallbackSource),
    },
    extra_streams: {
      value: rows.latestLift ? Math.round(rows.latestLift.extraStreamsPerDay * daysRunning(rows)) : null,
      source: liftSource,
    },
  };

  const targets: TargetCard[] = [...rows.targets]
    .sort((a, b) => METRIC_ORDER.indexOf(a.metric) - METRIC_ORDER.indexOf(b.metric))
    .map(({ metric, goal }) => ({
      metric,
      goal,
      current: currents[metric],
      status: calculateTargetStatus(goal, currents[metric].value),
    }));

  const lift = rows.latestLift ? toLiftRange(rows.latestLift, liftSource) : null;
  const verdict: VerdictView | null = rows.verdict
    ? {
        kind: rows.verdict.kind,
        computedAt: rows.verdict.computedAt.toISOString(),
        socialSize: rows.verdict.socialSize,
        conversion: toLiftRange(rows.verdict.lift, liftSource),
        situation: rows.verdict.situation,
        recommendation: rows.verdict.reason,
      }
    : null;

  return {
    campaign: {
      title: rows.campaign.title,
      song: rows.song.title,
      artist: rows.song.artist,
      start: toIsoDate(rows.campaign.start),
      durationDays: rows.campaign.durationDays,
      timeElapsedRatio: round(calculateTimeElapsedRatio(rows.campaign.start, rows.campaign.durationDays, rows.asOf), 3),
    },
    targets,
    waves: rows.waves.map((wave) => ({ date: toIsoDate(wave.date), size: wave.size, timing: wave.timing })),
    lift,
    verdict,
    influencers: { joined, invited, videos: rows.latestSnapshots.length },
    sources: uniqueSources([...targets.map((t) => t.current.source), ...(lift ? [lift.source] : [])]),
  };
}

function daysRunning(rows: SummaryRows): number {
  const end = new Date(rows.campaign.start.getTime() + rows.campaign.durationDays * MS_PER_DAY);
  const until = Math.min(end.getTime(), rows.asOf.getTime());
  return Math.max(0, Math.floor((until - rows.campaign.start.getTime()) / MS_PER_DAY));
}

function toLiftRange(lift: { extraStreamsPerDay: number; low: number; high: number }, source: DataSource): LiftRange {
  return {
    extraStreamsPerDay: Math.round(lift.extraStreamsPerDay),
    low: Math.round(lift.low),
    high: Math.round(lift.high),
    noClearEffect: lift.low <= 0 && lift.high >= 0,
    source,
  };
}

/** Simulated wins: if any input is simulated, the number must be labelled simulated. */
function pickSource(rows: SourcedRow[], fallback: DataSource): DataSource {
  if (rows.some((row) => row.source === "simulated")) return "simulated";
  return rows[0]?.source ?? fallback;
}

function uniqueSources(sources: DataSource[]): DataSource[] {
  return [...new Set(sources)];
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

// ---------- sources ----------

export class DatabaseCampaignSummarySource implements CampaignSummarySource {
  async loadSummary(campaignId: string): Promise<CampaignSummaryForAI> {
    const campaign = await db.campaign.findUnique({
      where: { id: campaignId },
      include: {
        song: true,
        targets: true,
        influencers: { select: { status: true } },
        videos: { select: { snapshots: { orderBy: { capturedAt: "desc" } } } },
        waves: { include: { timingCheck: true }, orderBy: { date: "asc" } },
        liftEstimates: { orderBy: { computedAt: "desc" }, take: 1 },
        verdicts: { include: { liftEstimate: true }, orderBy: { computedAt: "desc" } },
      },
    });
    if (!campaign) throw new CampaignNotFoundError(campaignId);

    const streams = await db.dailyStream.findMany({
      where: { songId: campaign.songId },
      select: { date: true, source: true },
      orderBy: { date: "desc" },
    });
    // HACKATHON SHORTCUT: seeded data ends before today, so a seeded campaign is read "as of" its last stored day.
    // Proper fix: a stored "data as of" date per campaign, shared with the dashboard route.
    const asOf = campaign.isSeeded && streams.length ? streams[0].date : new Date();
    const campaignEnd = new Date(campaign.start.getTime() + campaign.durationDays * MS_PER_DAY);
    const usage = await db.dailySoundUsage.findMany({
      where: {
        songId: campaign.songId,
        platform: "tiktok",
        date: { gte: campaign.start, lte: new Date(Math.min(campaignEnd.getTime(), asOf.getTime())) },
      },
      select: { creates: true, source: true },
    });
    // A final verdict wins over intermediate ones once it exists.
    const verdict = campaign.verdicts.find((v) => v.kind === "final") ?? campaign.verdicts[0] ?? null;

    return buildCampaignSummary({
      campaign,
      song: campaign.song,
      targets: campaign.targets,
      inviteStatuses: campaign.influencers.map((link) => link.status),
      latestSnapshots: campaign.videos.map((video) => video.snapshots.find((s) => s.capturedAt <= endOfDay(asOf)) ?? null),
      soundCreates: usage,
      streamSources: uniqueSources(streams.map((row) => row.source)),
      waves: campaign.waves.map((wave) => ({ date: wave.date, size: wave.size, timing: wave.timingCheck?.result ?? null })),
      latestLift: campaign.liftEstimates[0] ?? null,
      verdict: verdict && { ...verdict, lift: verdict.liftEstimate },
      asOf,
    });
  }
}

function endOfDay(date: Date): Date {
  return new Date(date.getTime() + MS_PER_DAY - 1);
}

/** Offline source for working on the chat UI without a database (the walking skeleton). */
export class MockCampaignSummarySource implements CampaignSummarySource {
  async loadSummary(): Promise<CampaignSummaryForAI> {
    return simulated_summary;
  }
}

export function createCampaignSummarySource(): CampaignSummarySource {
  return process.env.DATABASE_URL ? new DatabaseCampaignSummarySource() : new MockCampaignSummarySource();
}
