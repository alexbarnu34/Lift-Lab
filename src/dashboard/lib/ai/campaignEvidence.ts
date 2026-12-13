import type { CampaignGeoLiftView, CountryDailyPoint, DataSource } from "@/lib/contracts";
import { db } from "@/lib/db";
import { InvalidRequestError, NotFoundError } from "@/lib/errors";
import { getCampaignGeoLift } from "@/lib/geolift";
import { CHART_SOURCES, SOCIAL_SOURCES } from "@/lib/ml/cloudAnalyzer";
import { DAY, iso, measureMarket, PRE_DAYS, windowFor, type Observation } from "@/lib/ml/measurement";

/**
 * Owner: Job 4. The analyst chatbot's read-only view of one campaign's evidence.
 * Every number here is computed in code from stored rows, so the model reasons over results instead of doing
 * arithmetic itself (CLAUDE.md: the chatbot never computes numbers). Nothing here writes, apart from the live analysis
 * refresh (getCampaignGeoLift) that the dashboard and verdict routes already trigger.
 */

export type Phase = "before" | "during" | "after";

export interface StreamDay {
  date: string;
  phase: Phase;
  streams: number | null;
  expectedWithoutCampaign: number | null;
  extraStreams: number | null;
  chartRank: number | null;
  unusualJump: boolean;
  tiktokViews: number | null;
  source: DataSource;
}

export interface PeriodStats {
  from: string;
  to: string;
  daysWithStreams: number;
  averageStreams: number | null;
  averageExpectedWithoutCampaign: number | null;
  averageExtraStreams: number | null;
  totalExtraStreams: number | null;
  unusualJumpDays: number;
}

export interface LiftRun {
  status: string;
  extraStreamsPerDay: number | null;
  low: number | null;
  high: number | null;
  controlSongs: string[];
}

interface CampaignFacts {
  id: string;
  songId: string;
  artist: string;
  isSeeded: boolean;
  start: number;
  end: number;
  now: Date;
}

interface StreamRow {
  songId: string;
  day: number;
  streams: number;
  rank: number | null;
  source: DataSource;
}

const ROMANIA = "RO";

export class CampaignEvidence {
  private geoView?: Promise<CampaignGeoLiftView>;

  private constructor(
    private readonly ownerId: string,
    private readonly campaign: CampaignFacts,
  ) {}

  /** Only the logged-in label's campaigns: another label's id answers "not found". */
  static async open(ownerId: string, campaignId: string, now: Date): Promise<CampaignEvidence> {
    const found = await db.campaign.findFirst({
      where: { id: campaignId, ownerId },
      select: { id: true, songId: true, start: true, durationDays: true, isSeeded: true, song: { select: { artist: true } } },
    });
    if (!found) throw new NotFoundError("Campaign not found");
    const start = found.start.getTime();
    return new CampaignEvidence(ownerId, {
      id: found.id, songId: found.songId, artist: found.song.artist, isSeeded: found.isSeeded,
      start, end: start + found.durationDays * DAY, now,
    });
  }

  /** Daily streams in one country, with what the matched control songs say the song would have done anyway. */
  async dailyStreams(countryCode: string, phase: Phase | "all"): Promise<{ countryCode: string; campaignStart: string; campaignEndExclusive: string; days: StreamDay[] }> {
    const days = await this.streamDays(countryCode);
    return {
      countryCode,
      campaignStart: iso(this.campaign.start),
      campaignEndExclusive: iso(this.campaign.end),
      days: phase === "all" ? days : days.filter((day) => day.phase === phase),
    };
  }

  /** Averages for two date windows (inclusive), so "before vs during" never needs arithmetic from the model. */
  async comparePeriods(countryCode: string, first: { from: string; to: string }, second: { from: string; to: string }) {
    const days = await this.streamDays(countryCode);
    const firstStats = summarizePeriod(days, first);
    const secondStats = summarizePeriod(days, second);
    const change = firstStats.averageStreams && secondStats.averageStreams !== null
      ? secondStats.averageStreams - firstStats.averageStreams
      : null;
    return {
      countryCode,
      first: firstStats,
      second: secondStats,
      averageStreamsChange: change,
      averageStreamsChangePercent: change !== null && firstStats.averageStreams ? round1((100 * change) / firstStats.averageStreams) : null,
      source: days[0]?.source ?? null,
    };
  }

  /** The control songs and how each one moved: a control that jumped on its own drags the measured lift down. */
  async controlSongs() {
    if (!this.campaign.isSeeded) await this.geo(); // the live analysis refreshes the stored control list
    const controls = await db.controlSong.findMany({
      where: { campaignId: this.campaign.id },
      include: { song: { select: { title: true, artist: true } } },
      orderBy: { songId: "asc" },
    });
    const ids = [this.campaign.songId, ...controls.map((control) => control.songId)];
    const rows = await this.loadRomaniaStreams(ids);
    const movement = (songId: string) => {
      const own = rows.filter((row) => row.songId === songId);
      return { ...describeMovement(own, this.campaign), source: [...new Set(own.map((row) => row.source))].join("+") || null };
    };
    return {
      countryCode: ROMANIA,
      campaignSong: movement(this.campaign.songId),
      controls: controls.map((control) => ({
        songId: control.songId,
        title: control.song.title,
        artist: control.song.artist,
        whyChosen: control.reason,
        isWeakMatch: control.isWeak,
        ...movement(control.songId),
      })),
    };
  }

  /**
   * Posting days, views so far and the timing check of each wave. Never streams per video.
   * Counts views exactly like the verdict (assessCampaign): latest snapshot per post, taken after posting and before
   * the campaign end, social sources only. The total is given ready-made so the model never adds rows up itself.
   */
  async postingDays() {
    const until = Math.min(this.campaign.end, this.campaign.now.getTime() + 1);
    const videos = await db.video.findMany({
      where: { campaignId: this.campaign.id, source: { in: SOCIAL_SOURCES }, postedAt: { gte: new Date(this.campaign.start), lt: new Date(until) } },
      include: { snapshots: { where: { source: { in: SOCIAL_SOURCES }, capturedAt: { lt: new Date(until) } }, orderBy: { capturedAt: "desc" } } },
      orderBy: { postedAt: "asc" },
    });
    const byDay = new Map<string, { date: string; posts: number; viewsSoFar: number; postsWithoutViews: number; sources: Set<DataSource> }>();
    for (const video of videos) {
      const date = iso(video.postedAt.getTime());
      const day = byDay.get(date) ?? { date, posts: 0, viewsSoFar: 0, postsWithoutViews: 0, sources: new Set<DataSource>() };
      byDay.set(date, day);
      day.posts += 1;
      const latest = video.snapshots.find((snapshot) => snapshot.capturedAt >= video.postedAt);
      if (latest) day.viewsSoFar += latest.views;
      else day.postsWithoutViews += 1;
      day.sources.add(latest?.source ?? video.source);
    }
    const days = [...byDay.values()];
    const complete = days.length > 0 && days.every((day) => day.postsWithoutViews === 0);
    const waves = await db.wave.findMany({
      where: { campaignId: this.campaign.id }, include: { timingCheck: true }, orderBy: { date: "asc" },
    });
    const sources = new Set(days.flatMap((day) => [...day.sources]));
    return {
      totalPosts: videos.length,
      // Null when a post has no view count yet: the verdict then waits for social data instead of using a partial total.
      totalViewsOnCampaignPosts: complete ? days.reduce((sum, day) => sum + day.viewsSoFar, 0) : null,
      source: [...sources].join("+") || null,
      postingDays: days.map(({ sources: daySources, ...day }) => ({ ...day, source: [...daySources].join("+") })),
      waves: waves.map((wave) => ({ date: iso(wave.date.getTime()), size: wave.size, timing: wave.timingCheck?.result ?? null })),
    };
  }

  /** Re-runs the Romanian lift with one control song left out: the analysis picks the next best match in its place. */
  async liftWithoutControl(songId: string): Promise<{ removedSong: string; original: LiftRun; withoutIt: LiftRun }> {
    if (this.campaign.isSeeded) {
      throw new InvalidRequestError("Simulated demo campaigns keep their stored lift; a re-run is only possible on chart campaigns.");
    }
    const removed = await db.song.findUnique({ where: { id: songId }, select: { title: true, artist: true } });
    if (!removed) throw new InvalidRequestError(`Unknown song id ${songId}. Use an id from get_control_songs.`);
    const panel = await this.loadLivePanel();
    const titles = await this.songTitles(panel.rows.map((row) => row.songId));
    const run = (excluded: Set<string>): LiftRun => {
      const result = measureMarket(panel.rows, this.campaign.songId, panel.window, [], excluded);
      return {
        status: result.status,
        extraStreamsPerDay: result.summary?.extraStreamsPerDay ?? null,
        low: result.summary?.low ?? null,
        high: result.summary?.high ?? null,
        controlSongs: (result.summary?.controlIds ?? []).map((id) => titles.get(id) ?? id),
      };
    };
    return {
      removedSong: `${removed.title} (${removed.artist})`,
      original: run(panel.excluded),
      withoutIt: run(new Set([...panel.excluded, songId])),
    };
  }

  private geo(): Promise<CampaignGeoLiftView> {
    this.geoView ??= getCampaignGeoLift(this.ownerId, this.campaign.id);
    return this.geoView;
  }

  private async streamDays(countryCode: string): Promise<StreamDay[]> {
    const geo = await this.geo();
    const points = geo.dailyByCountry[countryCode];
    if (points?.length) return points.map((point) => toStreamDay(point, this.campaign));
    if (countryCode !== ROMANIA) {
      const available = Object.keys(geo.dailyByCountry).join(", ") || "none";
      throw new InvalidRequestError(`No daily data for ${countryCode}. Countries with data: ${available}.`);
    }
    // Simulated demo campaigns keep Romania's series in DailyStream, without an expected line.
    const rows = await this.loadRomaniaStreams([this.campaign.songId]);
    return rows.map((row) => ({
      date: iso(row.day), phase: phaseOf(row.day, this.campaign), streams: row.streams,
      expectedWithoutCampaign: null, extraStreams: null, chartRank: row.rank, unusualJump: false, tiktokViews: null, source: row.source,
    }));
  }

  /** From 14 days before the start (the matching period) to today or the campaign end. Missing days stay missing. */
  private async loadRomaniaStreams(songIds: string[]): Promise<StreamRow[]> {
    const date = { gte: new Date(this.campaign.start - PRE_DAYS * DAY), lt: new Date(Math.min(this.campaign.end, this.campaign.now.getTime() + 1)) };
    if (this.campaign.isSeeded) {
      const rows = await db.dailyStream.findMany({ where: { songId: { in: songIds }, date }, orderBy: { date: "asc" } });
      return rows.map((row) => ({ songId: row.songId, day: row.date.getTime(), streams: row.streams, rank: row.rank, source: row.source }));
    }
    const rows = await db.songCountryDaily.findMany({
      where: { songId: { in: songIds }, countryCode: ROMANIA, source: { in: CHART_SOURCES }, spotifyStreams: { gt: 0 }, date },
      orderBy: { date: "asc" },
    });
    return rows.map((row) => ({ songId: row.songId, day: row.date.getTime(), streams: row.spotifyStreams!, rank: row.spotifyRank, source: row.source }));
  }

  /**
   * Same inputs as runCloudCampaignAnalysis for Romania (window, chart lag, candidates, overlapping campaigns),
   * read without its transaction or writes. HACKATHON SHORTCUT: extract one shared loader in lib/ml so the two can't drift.
   */
  private async loadLivePanel(): Promise<{ rows: Observation[]; window: ReturnType<typeof windowFor>; excluded: Set<string> }> {
    const { start, end, songId, artist, now, id } = this.campaign;
    const window = windowFor(new Date(start), Math.round((end - start) / DAY), now);
    if (window.until < window.end && window.until > window.start) {
      const latest = await db.songCountryDaily.findFirst({
        where: { countryCode: ROMANIA, source: { in: CHART_SOURCES }, spotifyStreams: { gt: 0 },
          date: { gte: new Date(window.until - 3 * DAY), lt: new Date(window.until) } },
        orderBy: { date: "desc" }, select: { date: true },
      });
      if (latest) window.until = latest.date.getTime() + DAY;
    }
    const date = { gte: new Date(window.start - PRE_DAYS * DAY), lt: new Date(window.until) };
    const rows = await db.songCountryDaily.findMany({
      where: { countryCode: ROMANIA, source: { in: CHART_SOURCES }, spotifyStreams: { gt: 0 }, date,
        OR: [{ songId }, { song: { artist: { not: artist, mode: "insensitive" } } }] },
      select: { songId: true, countryCode: true, date: true, spotifyStreams: true, spotifyRank: true, source: true },
      orderBy: [{ songId: "asc" }, { date: "asc" }],
    });
    const others = await db.campaign.findMany({
      where: { id: { not: id }, isSeeded: false, start: { lt: new Date(window.until) } },
      select: { songId: true, start: true, durationDays: true },
    });
    const excluded = new Set(others.filter((c) => c.start.getTime() + c.durationDays * DAY > date.gte.getTime()).map((c) => c.songId));
    return {
      rows: rows.map((row) => ({ ...row, youtubeViews: null, youtubeRank: null, youtubeWindowDays: null })),
      window,
      excluded,
    };
  }

  private async songTitles(songIds: string[]): Promise<Map<string, string>> {
    const songs = await db.song.findMany({ where: { id: { in: [...new Set(songIds)] } }, select: { id: true, title: true, artist: true } });
    return new Map(songs.map((song) => [song.id, `${song.title} (${song.artist})`]));
  }
}

function phaseOf(day: number, campaign: Pick<CampaignFacts, "start" | "end">): Phase {
  if (day < campaign.start) return "before";
  return day < campaign.end ? "during" : "after";
}

function toStreamDay(point: CountryDailyPoint, campaign: CampaignFacts): StreamDay {
  return {
    date: point.date,
    phase: phaseOf(Date.parse(point.date), campaign),
    streams: point.spotifyStreams,
    expectedWithoutCampaign: roundOrNull(point.counterfactualStreams),
    extraStreams: roundOrNull(point.predictedExtraStreams),
    chartRank: point.spotifyRank,
    unusualJump: point.isAnomaly,
    tiktokViews: point.tiktokViews,
    source: point.source,
  };
}

export function summarizePeriod(days: StreamDay[], window: { from: string; to: string }): PeriodStats {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(window.from) || !/^\d{4}-\d{2}-\d{2}$/.test(window.to)) {
    throw new InvalidRequestError("Dates must be YYYY-MM-DD.");
  }
  const inside = days.filter((day) => day.date >= window.from && day.date <= window.to);
  const withStreams = inside.filter((day) => day.streams !== null);
  const extras = inside.flatMap((day) => (day.extraStreams === null ? [] : [day.extraStreams]));
  return {
    ...window,
    daysWithStreams: withStreams.length,
    averageStreams: averageOrNull(withStreams.map((day) => day.streams!)),
    averageExpectedWithoutCampaign: averageOrNull(inside.flatMap((day) => (day.expectedWithoutCampaign === null ? [] : [day.expectedWithoutCampaign]))),
    averageExtraStreams: averageOrNull(extras),
    totalExtraStreams: extras.length ? Math.round(extras.reduce((sum, value) => sum + value, 0)) : null,
    unusualJumpDays: inside.filter((day) => day.unusualJump).length,
  };
}

export function describeMovement(rows: Pick<StreamRow, "day" | "streams">[], campaign: Pick<CampaignFacts, "start" | "end">) {
  const before = rows.filter((row) => row.day < campaign.start).map((row) => row.streams);
  const during = rows.filter((row) => row.day >= campaign.start && row.day < campaign.end).map((row) => row.streams);
  const averageBefore = averageOrNull(before);
  const averageDuring = averageOrNull(during);
  return {
    chartDaysBefore: before.length,
    chartDaysDuring: during.length,
    averageStreamsBefore: averageBefore,
    averageStreamsDuring: averageDuring,
    changePercent: averageBefore && averageDuring !== null ? round1((100 * (averageDuring - averageBefore)) / averageBefore) : null,
  };
}

function averageOrNull(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

function roundOrNull(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
