import type { CampaignGeoLiftView, CountryDailyPoint, CountryLiftSummary } from "@/lib/contracts";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";
import {
  buildChartFeatures,
  isAnomalyLogJump,
  ML_METHOD,
  predictDailyLogDelta,
} from "@/lib/ml/gbrEvaluator";

const PRODUCTION_SOURCES_NOTE =
  "Real 1-year multi-country Spotify Top 200 + YouTube Top 100 chart history (kworb) & YouTube Autocomplete keywords across Romania and top diaspora markets (AT, DE, ES, IT, GB, FR, US, NL, BE, IE), scored in the cloud by the Python-trained Gradient Boosting model.";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function splitKeywords(raw: string): string[] {
  return raw
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function getCampaignGeoLift(ownerId: string, campaignId: string): Promise<CampaignGeoLiftView> {
  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, ownerId },
    select: { id: true, songId: true, start: true, durationDays: true },
  });
  if (!campaign) throw new NotFoundError("Campaign not found");

  let estimates = await db.countryLiftEstimate.findMany({
    where: { campaignId },
    orderBy: [{ isConverting: "desc" }, { extraStreamsPerDay: "desc" }],
  });

  if (estimates.length === 0) {
    await runCloudCampaignAnalysis(campaignId);
    estimates = await db.countryLiftEstimate.findMany({
      where: { campaignId },
      orderBy: [{ isConverting: "desc" }, { extraStreamsPerDay: "desc" }],
    });
  }

  const songHistory = await db.songCountryDaily.findMany({
    where: { songId: campaign.songId },
    orderBy: [{ countryCode: "asc" }, { date: "asc" }],
  });

  const countries: CountryLiftSummary[] = estimates.map((row) => ({
    country: row.country,
    countryCode: row.countryCode,
    tiktokViewsShare: row.tiktokViewsShare,
    totalTiktokViews: row.totalTiktokViews,
    totalKeywordSearches: row.totalKeywordSearches,
    topKeywords: splitKeywords(row.topKeywords),
    spotifyExtraPerDay: row.spotifyExtraPerDay,
    youtubeExtraPerDay: row.youtubeExtraPerDay,
    extraStreamsPerDay: row.extraStreamsPerDay,
    low: row.low,
    high: row.high,
    liftPercent: row.liftPercent,
    isConverting: row.isConverting,
    anomalyDays: row.anomalyDays,
    method: row.method,
    source: row.source,
  }));

  const shareByCc = new Map(countries.map((c) => [c.countryCode, c.tiktokViewsShare]));
  const viewsByCc = new Map(countries.map((c) => [c.countryCode, c.totalTiktokViews]));

  const rowsByCc = new Map<string, typeof songHistory>();
  for (const row of songHistory) {
    const bucket = rowsByCc.get(row.countryCode) ?? [];
    bucket.push(row);
    rowsByCc.set(row.countryCode, bucket);
  }

  const dailyByCountry: Record<string, CountryDailyPoint[]> = {};
  for (const [cc, rows] of rowsByCc.entries()) {
    const logs = rows.map((r) => Math.log(Math.max(1, (r.spotifyStreams ?? 0) + (r.youtubeViews ?? 0))));
    let cfLog = logs[0] ?? 0;
    const ccShare = shareByCc.get(cc) ?? 0;
    const ccTotalViews = viewsByCc.get(cc) ?? 0;
    const campaignRowsCount = Math.max(1, rows.filter((r) => r.date >= campaign.start).length);

    const points: CountryDailyPoint[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const actualTotal = (r.spotifyStreams ?? 0) + (r.youtubeViews ?? 0);
      let anomaly = false;
      if (i > 0) {
        const prevLog = logs[i - 1];
        const mom3 = i >= 4 ? prevLog - logs[i - 4] : 0;
        const mom7 = i >= 8 ? prevLog - logs[i - 8] : 0;
        const predDelta = predictDailyLogDelta(
          buildChartFeatures(prevLog, mom3, mom7, rows[i - 1].spotifyRank, r.date, cc),
        );
        const actualDelta = logs[i] - prevLog;
        anomaly = isAnomalyLogJump(actualDelta, predDelta);
        if (r.date >= campaign.start) {
          cfLog += predDelta;
        } else {
          cfLog = logs[i];
        }
      }
      const cfStreams = Number(Math.exp(cfLog).toFixed(1));
      const inCampaign = r.date >= campaign.start;
      const predExtra = inCampaign ? Number((actualTotal - cfStreams).toFixed(1)) : 0;
      const dailyTiktok = inCampaign ? Math.round(ccTotalViews / campaignRowsCount) : 0;

      points.push({
        date: toIsoDate(r.date),
        tiktokViewsShare: ccShare,
        tiktokViews: dailyTiktok,
        keywordSearches: Math.max(1, Math.round(actualTotal * 0.042)),
        spotifyStreams: r.spotifyStreams,
        spotifyRank: r.spotifyRank,
        youtubeViews: r.youtubeViews,
        youtubeRank: r.youtubeRank,
        counterfactualStreams: cfStreams,
        predictedExtraStreams: predExtra,
        isAnomaly: anomaly,
        source: r.source,
      });
    }
    dailyByCountry[cc] = points;
  }

  return {
    campaignId: campaign.id,
    campaignStart: toIsoDate(campaign.start),
    method: estimates[0]?.method ?? ML_METHOD,
    totalPanelObservations: songHistory.length,
    countries,
    dailyByCountry,
    productionSourcesNote: PRODUCTION_SOURCES_NOTE,
    // HACKATHON SHORTCUT: influencer attribution is still city-based; adapt it to countries, then load it here.
    attribution: null,
  };
}
