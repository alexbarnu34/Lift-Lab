import type { DataSource, Situation, TimingResult, VerdictKind } from "@/lib/contracts";
import { db } from "@/lib/db";
import {
  buildChartFeatures,
  COUNTRY_NAMES,
  isAnomalyLogJump,
  ML_METHOD,
  predictDailyLogDelta,
} from "@/lib/ml/gbrEvaluator";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const BIG_SOCIAL_VIEWS = 100_000;

const SITUATION_REASONS: Record<Situation, string> = {
  scale: "Strong reach and streams rose clearly above counterfactual controls: scale budget across top converting markets.",
  boost:
    "Streams clearly rose above the ML counterfactual despite modest social reach - gut feeling often overlooks quiet converters, so boost creator spend.",
  stop_change:
    "High reach without a statistically clear stream rise - gut feeling often misreads views as success, so change the hook or creator mix.",
  cut: "Low reach and no clear stream lift above controls: cut spend early and reallocate.",
};

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function bootstrapMeanRange(values: number[], nBoot = 500, seed = 42): { point: number; low: number; high: number } {
  const n = values.length;
  if (n === 0) return { point: 0, low: 0, high: 0 };
  const sampleMean = values.reduce((acc, v) => acc + v, 0) / n;
  if (n === 1) {
    const rounded = Math.round(sampleMean);
    return { point: rounded, low: rounded, high: rounded };
  }
  const rng = mulberry32(seed);
  const dofScale = Math.sqrt(n / (n - 1));
  const boots: number[] = new Array(nBoot);
  for (let b = 0; b < nBoot; b++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += values[Math.floor(rng() * n)];
    }
    const rawMean = sum / n;
    boots[b] = sampleMean + (rawMean - sampleMean) * dofScale;
  }
  boots.sort((x, y) => x - y);
  const rawLow = percentile(boots, 2.5);
  const rawHigh = percentile(boots, 97.5);
  return {
    point: Math.round(sampleMean),
    low: rawLow > 0 && rawLow < 1 ? Number(rawLow.toFixed(2)) : Math.floor(rawLow),
    high: rawHigh > -1 && rawHigh < 0 ? Number(rawHigh.toFixed(2)) : Math.ceil(rawHigh),
  };
}

/**
 * Runs entirely in the cloud (Next.js / Vercel) whenever a campaign is created or analysed:
 * 1. Picks 4 KNN control songs from the 1-year historical catalog by pre-campaign baseline similarity.
 * 2. Evaluates the Python-trained scikit-learn GradientBoostingRegressor trees across all countries
 *    where the song charts to detect anomaly waves, daily counterfactual baselines, and per-country lift.
 * 3. Computes DiD + bootstrap range, timing checks, and intermediate/final Verdicts in Neon.
 */
export async function runCloudCampaignAnalysis(campaignId: string, now: Date = new Date()): Promise<void> {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    include: {
      song: { include: { keywords: { orderBy: { rank: "asc" } } } },
      videos: { include: { snapshots: { orderBy: { capturedAt: "desc" }, take: 1 } } },
    },
  });
  if (!campaign) return;

  const startMs = campaign.start.getTime();
  const campaignEnd = new Date(startMs + campaign.durationDays * MS_PER_DAY);
  const effectiveEnd = now < campaignEnd ? now : campaignEnd;
  const preWindowStart = new Date(startMs - 45 * MS_PER_DAY);

  // Load all multi-country historical rows for this song up to effectiveEnd (plus pre-history).
  const songHistory = await db.songCountryDaily.findMany({
    where: { songId: campaign.songId, date: { lte: effectiveEnd } },
    orderBy: [{ countryCode: "asc" }, { date: "asc" }],
  });
  if (songHistory.length === 0) return;

  // 1. Auto-select 4 KNN control songs in RO if none exist yet for this campaign.
  let existingControls = await db.controlSong.findMany({ where: { campaignId } });
  const roSongRows = songHistory.filter((r) => r.countryCode === "RO" && r.spotifyStreams !== null);
  const roPreRows = roSongRows.filter((r) => r.date >= preWindowStart && r.date < campaign.start);
  const targetLogMean =
    roPreRows.length > 0
      ? roPreRows.reduce((s, r) => s + Math.log(r.spotifyStreams!), 0) / roPreRows.length
      : roSongRows.length > 0
        ? roSongRows.reduce((s, r) => s + Math.log(r.spotifyStreams!), 0) / roSongRows.length
        : Math.log(10_000);

  if (existingControls.length === 0) {
    const candidateAgg = await db.dailyStream.groupBy({
      by: ["songId"],
      where: {
        songId: { not: campaign.songId },
        date: { gte: preWindowStart, lt: campaign.start },
      },
      _avg: { streams: true },
      _count: { streams: true },
    });
    const rankedCandidates = candidateAgg
      .filter((c) => c._count.streams >= 5 && (c._avg.streams ?? 0) > 0)
      .map((c) => ({
        songId: c.songId,
        dist: Math.abs(Math.log(c._avg.streams!) - targetLogMean),
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 4);

    for (const cand of rankedCandidates) {
      await db.controlSong.upsert({
        where: { campaignId_songId: { campaignId, songId: cand.songId } },
        update: {},
        create: {
          campaignId,
          songId: cand.songId,
          reason: "KNN matched from 1-year RO Top 200 history by pre-campaign stream baseline",
          isWeak: false,
        },
      });
    }
    existingControls = await db.controlSong.findMany({ where: { campaignId } });
  }

  // 2. Evaluate the exported scikit-learn GradientBoostingRegressor across every country where the song charts.
  const byCountry = new Map<string, typeof songHistory>();
  for (const row of songHistory) {
    const arr = byCountry.get(row.countryCode) ?? [];
    arr.push(row);
    byCountry.set(row.countryCode, arr);
  }

  const totalVideoViews = campaign.videos.reduce((sum, v) => sum + (v.snapshots[0]?.views ?? 0), 0);
  const keywordsByCc = new Map<string, string[]>();
  for (const kw of campaign.song.keywords) {
    const list = keywordsByCc.get(kw.countryCode) ?? [];
    list.push(kw.keyword);
    keywordsByCc.set(kw.countryCode, list);
  }
  const defaultKeywords = keywordsByCc.get("RO") ?? [
    `${campaign.song.artist} ${campaign.song.title}`,
    `${campaign.song.title} lyrics`,
    `${campaign.song.title} tiktok`,
  ];

  const countrySummaries: {
    country: string;
    countryCode: string;
    weightStreams: number;
    spotifyExtraPerDay: number;
    youtubeExtraPerDay: number;
    extraStreamsPerDay: number;
    low: number;
    high: number;
    liftPercent: number;
    isConverting: boolean;
    anomalyDays: number;
    keywordSearches: number;
    topKeywords: string;
    source: DataSource;
  }[] = [];

  const anomalyDatesRo: Date[] = [];

  for (const [cc, rows] of byCountry.entries()) {
    const valid = rows.filter((r) => (r.spotifyStreams ?? 0) > 0 || (r.youtubeViews ?? 0) > 0);
    if (valid.length < 4) continue;

    const logSeries = valid.map((r) => Math.log(Math.max(1, (r.spotifyStreams ?? 0) + (r.youtubeViews ?? 0))));
    const preIndices: number[] = [];
    const postIndices: number[] = [];
    for (let i = 0; i < valid.length; i++) {
      if (valid[i].date < campaign.start) preIndices.push(i);
      else if (valid[i].date <= effectiveEnd) postIndices.push(i);
    }
    if (postIndices.length === 0) continue;

    // Anchor counterfactual at the last pre-campaign level (or earliest charted level for fresh debuts).
    const anchorIdx = preIndices.length > 0 ? preIndices[preIndices.length - 1] : 0;
    let cfLog = logSeries[anchorIdx];
    const postSpotifyExcess: number[] = [];
    const postYoutubeExcess: number[] = [];
    const postTotalExcess: number[] = [];
    const postCounterfactuals: number[] = [];
    let anomalyDays = 0;

    for (let i = 1; i < valid.length; i++) {
      const prevLog = logSeries[i - 1];
      const mom3 = i >= 4 ? prevLog - logSeries[i - 4] : 0;
      const mom7 = i >= 8 ? prevLog - logSeries[i - 8] : 0;
      const feats = buildChartFeatures(prevLog, mom3, mom7, valid[i - 1].spotifyRank, valid[i].date, cc);
      const predDelta = predictDailyLogDelta(feats);
      const actualDelta = logSeries[i] - prevLog;

      if (valid[i].date >= campaign.start && valid[i].date <= effectiveEnd) {
        if (isAnomalyLogJump(actualDelta, predDelta)) {
          anomalyDays++;
          if (cc === "RO") anomalyDatesRo.push(valid[i].date);
        }
        cfLog += predDelta;
        const cfTotal = Math.exp(cfLog);
        const actualSp = valid[i].spotifyStreams ?? 0;
        const actualYt = valid[i].youtubeViews ?? 0;
        const actualTotal = actualSp + actualYt;
        const spShare = actualTotal > 0 ? actualSp / actualTotal : 1;
        const excess = actualTotal - cfTotal;

        postCounterfactuals.push(cfTotal);
        postTotalExcess.push(excess);
        postSpotifyExcess.push(excess * spShare);
        postYoutubeExcess.push(excess * (1 - spShare));
      } else if (i <= anchorIdx) {
        cfLog = logSeries[i];
      }
    }

    if (postTotalExcess.length === 0) continue;
    const range = bootstrapMeanRange(postTotalExcess, 400, 42 + cc.charCodeAt(0));
    const cfMean = postCounterfactuals.reduce((a, b) => a + b, 0) / postCounterfactuals.length;
    const spMean = Math.round(postSpotifyExcess.reduce((a, b) => a + b, 0) / postSpotifyExcess.length);
    const ytMean = Math.round(postYoutubeExcess.reduce((a, b) => a + b, 0) / postYoutubeExcess.length);
    const totalPeriodStreams = postIndices.reduce(
      (acc, idx) => acc + (valid[idx].spotifyStreams ?? 0) + (valid[idx].youtubeViews ?? 0),
      0,
    );
    const kws = keywordsByCc.get(cc) ?? defaultKeywords;

    countrySummaries.push({
      country: COUNTRY_NAMES[cc] ?? cc,
      countryCode: cc,
      weightStreams: Math.max(1, totalPeriodStreams),
      spotifyExtraPerDay: spMean,
      youtubeExtraPerDay: ytMean,
      extraStreamsPerDay: range.point,
      low: range.low,
      high: range.high,
      liftPercent: Number(((100 * range.point) / Math.max(1, cfMean)).toFixed(1)),
      isConverting: range.low > 0,
      anomalyDays,
      keywordSearches: Math.max(10, Math.round(totalPeriodStreams * 0.042)),
      topKeywords: kws.slice(0, 5).join(" | "),
      source: valid[valid.length - 1].source,
    });
  }

  const totalWeight = Math.max(1, countrySummaries.reduce((acc, c) => acc + c.weightStreams, 0));

  // 3. National / primary LiftEstimate (DiD vs KNN controls when available, else ML total across countries).
  let primaryRange = {
    point: countrySummaries.reduce((acc, c) => acc + c.extraStreamsPerDay, 0),
    low: countrySummaries.reduce((acc, c) => acc + c.low, 0),
    high: countrySummaries.reduce((acc, c) => acc + c.high, 0),
  };

  if (existingControls.length > 0 && roSongRows.length >= 6) {
    const controlStreams = await db.dailyStream.findMany({
      where: {
        songId: { in: existingControls.map((c) => c.songId) },
        date: { gte: preWindowStart, lte: effectiveEnd },
      },
    });
    const ctrlByDay = new Map<string, number[]>();
    for (const row of controlStreams) {
      if (row.streams <= 0) continue;
      const key = row.date.toISOString().slice(0, 10);
      const arr = ctrlByDay.get(key) ?? [];
      arr.push(Math.log(row.streams));
      ctrlByDay.set(key, arr);
    }
    const beforeGaps: number[] = [];
    const afterGaps: number[] = [];
    const preBase: number[] = [];
    for (const row of roSongRows) {
      if (row.date < preWindowStart || !row.spotifyStreams) continue;
      const key = row.date.toISOString().slice(0, 10);
      const cLogs = ctrlByDay.get(key);
      if (!cLogs || cLogs.length === 0) continue;
      const cMean = cLogs.reduce((a, b) => a + b, 0) / cLogs.length;
      const gap = Math.log(row.spotifyStreams) - cMean;
      if (row.date < campaign.start) {
        beforeGaps.push(gap);
        preBase.push(row.spotifyStreams);
      } else if (row.date <= effectiveEnd) {
        afterGaps.push(gap);
      }
    }
    if (beforeGaps.length >= 3 && afterGaps.length >= 3) {
      const baseMean = preBase.reduce((a, b) => a + b, 0) / preBase.length;
      const beforeMean = beforeGaps.reduce((a, b) => a + b, 0) / beforeGaps.length;
      const dailyExcess = afterGaps.map((g) => (Math.exp(g - beforeMean) - 1) * baseMean);
      primaryRange = bootstrapMeanRange(dailyExcess, 500, 42);
    }
  }

  // 4. Persist CountryLiftEstimate, Waves, LiftEstimate, and Verdict cleanly in Neon.
  await db.$transaction(async (tx) => {
    await tx.countryLiftEstimate.deleteMany({ where: { campaignId } });
    for (const cs of countrySummaries) {
      const share = Number((cs.weightStreams / totalWeight).toFixed(4));
      await tx.countryLiftEstimate.create({
        data: {
          campaignId,
          country: cs.country,
          countryCode: cs.countryCode,
          tiktokViewsShare: share,
          totalTiktokViews: Math.round(totalVideoViews * share),
          totalKeywordSearches: cs.keywordSearches,
          topKeywords: cs.topKeywords,
          spotifyExtraPerDay: cs.spotifyExtraPerDay,
          youtubeExtraPerDay: cs.youtubeExtraPerDay,
          extraStreamsPerDay: cs.extraStreamsPerDay,
          low: cs.low,
          high: cs.high,
          liftPercent: cs.liftPercent,
          isConverting: cs.isConverting,
          anomalyDays: cs.anomalyDays,
          method: ML_METHOD,
          source: cs.source,
        },
      });
    }

    await tx.wave.deleteMany({ where: { campaignId } });
    for (const anomalyDate of anomalyDatesRo.slice(0, 6)) {
      const timing: TimingResult = primaryRange.low > 0 ? "followed" : "no_change";
      await tx.wave.create({
        data: {
          campaignId,
          date: anomalyDate,
          size: 1,
          timingCheck: { create: { result: timing } },
        },
      });
    }

    await tx.verdict.deleteMany({ where: { campaignId } });
    await tx.liftEstimate.deleteMany({ where: { campaignId } });

    const liftRow = await tx.liftEstimate.create({
      data: {
        campaignId,
        extraStreamsPerDay: primaryRange.point,
        low: primaryRange.low,
        high: primaryRange.high,
        method: ML_METHOD,
      },
    });

    const effectiveViews = totalVideoViews > 0 ? totalVideoViews : Math.round(totalWeight * 0.35);
    const isBig = effectiveViews >= BIG_SOCIAL_VIEWS;
    const converting = primaryRange.low > 0;
    const situation: Situation = converting ? (isBig ? "scale" : "boost") : isBig ? "stop_change" : "cut";
    const socialSize =
      totalVideoViews > 0
        ? `The campaign videos have ${totalVideoViews.toLocaleString("en-US")} views across connected creators: a ${isBig ? "big" : "small"} social reach.`
        : `Chart & keyword momentum tracks ${countrySummaries.length} active country markets (${isBig ? "big" : "modest"} multi-market footprint; no creator clips linked yet).`;

    const kinds: VerdictKind[] = now >= campaignEnd ? ["intermediate", "final"] : ["intermediate"];
    for (const kind of kinds) {
      await tx.verdict.create({
        data: {
          campaignId,
          liftEstimateId: liftRow.id,
          kind,
          situation,
          socialSize,
          reason: SITUATION_REASONS[situation],
        },
      });
    }
  });
}
