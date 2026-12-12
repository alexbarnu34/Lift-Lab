import type { CampaignGeoLiftView, CityDailyPoint, CityLiftSummary } from "@/lib/contracts";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";

const PRODUCTION_SOURCES_NOTE =
  "Simulated City x Day panel. In production, daily city streams come from Spotify for Artists / distributor trend feeds and city view shares from TikTok Location Analytics.";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getCampaignGeoLift(ownerId: string, campaignId: string): Promise<CampaignGeoLiftView> {
  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, ownerId },
    select: { id: true, start: true },
  });
  if (!campaign) throw new NotFoundError("Campaign not found");

  const [estimates, dailyRows] = await Promise.all([
    db.cityLiftEstimate.findMany({
      where: { campaignId },
      orderBy: [{ isConverting: "desc" }, { extraStreamsPerDay: "desc" }],
    }),
    db.cityDailyMetric.findMany({
      where: { campaignId },
      orderBy: [{ city: "asc" }, { date: "asc" }],
    }),
  ]);

  const cities: CityLiftSummary[] = estimates.map((row) => ({
    city: row.city,
    country: row.country,
    tiktokViewsShare: row.tiktokViewsShare,
    totalTiktokViews: row.totalTiktokViews,
    extraStreamsPerDay: row.extraStreamsPerDay,
    low: row.low,
    high: row.high,
    liftPercent: row.liftPercent,
    isConverting: row.isConverting,
    anomalyDays: row.anomalyDays,
    method: row.method,
    source: row.source,
  }));

  const dailyByCity: Record<string, CityDailyPoint[]> = {};
  for (const row of dailyRows) {
    const bucket = dailyByCity[row.city] ?? (dailyByCity[row.city] = []);
    bucket.push({
      date: toIsoDate(row.date),
      tiktokViewsShare: row.tiktokViewsShare,
      tiktokViews: row.tiktokViews,
      spotifyStreams: row.spotifyStreams,
      counterfactualStreams: row.counterfactualStreams,
      predictedExtraStreams: row.predictedExtraStreams,
      isAnomaly: row.isAnomaly,
      source: row.source,
    });
  }

  return {
    campaignId: campaign.id,
    campaignStart: toIsoDate(campaign.start),
    method: estimates[0]?.method ?? "gbr_double_ml_city_panel",
    totalPanelObservations: dailyRows.length,
    cities,
    dailyByCity,
    productionSourcesNote: PRODUCTION_SOURCES_NOTE,
  };
}
