import type {
  AttributionRole,
  CampaignAttributionView,
  CampaignGeoLiftView,
  CityDailyPoint,
  CityLiftSummary,
  ConfidenceLevel,
  InfluencerAttribution,
  InfluencerConversion,
} from "@/lib/contracts";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";

const PRODUCTION_SOURCES_NOTE =
  "Simulated City x Day panel. In production, daily city streams come from Spotify for Artists / distributor trend feeds and city view shares from TikTok Location Analytics.";

/** Decision rule: name a leader only when they explain the most in at least 80% of the resamples. */
export const ATTRIBUTION_LEAD_THRESHOLD = 0.8;
/**
 * A city tells influencers apart when one of them holds most of its views AND clearly more than their
 * usual share: Ana with 65% of all views having 65% of Bucharest says nothing, 97% of Timisoara does.
 */
const MOSTLY_THEIRS = 0.5;
const ABOVE_USUAL_SHARE = 0.2;
const TOP_CITIES = 5;
/** Same cut as the analysis (attribution.py): below 10% of the city lift an influencer helped little. */
const HELPED_SHARE = 0.1;

function confidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 0.8) return "high";
  if (confidence >= 0.5) return "medium";
  return "low";
}

/** Lift share against views share: 1 means their views turned into lift exactly in proportion. */
function conversionOf(liftShare: number, viewsShare: number): InfluencerConversion {
  const efficiency = viewsShare > 0 ? liftShare / viewsShare : 0;
  if (efficiency >= 0.8) return "converted";
  if (efficiency >= 0.15) return "partly";
  return "empty";
}

function roleOf(index: number, liftShare: number): AttributionRole {
  if (index === 0) return "led";
  return liftShare >= HELPED_SHARE ? "helped" : "little";
}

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
    attribution: await loadAttribution(campaignId, campaign.start, cities),
  };
}

async function loadAttribution(
  campaignId: string,
  campaignStart: Date,
  cities: CityLiftSummary[],
): Promise<CampaignAttributionView | null> {
  const [shares, cityViews] = await Promise.all([
    db.influencerLiftShare.findMany({
      where: { campaignId },
      include: { influencer: { select: { displayName: true, email: true } } },
      orderBy: { liftShare: "desc" },
    }),
    db.videoCityDailyView.findMany({
      where: { video: { campaignId }, date: { gte: campaignStart } },
      select: { city: true, country: true, views: true, video: { select: { influencerId: true } } },
    }),
  ]);
  if (shares.length === 0) return null;

  const converting = new Set(cities.filter((c) => c.isConverting).map((c) => c.city));
  const byInfluencer = new Map<string, Map<string, { country: string; views: number }>>();
  const cityTotals = new Map<string, number>();
  for (const row of cityViews) {
    const own = byInfluencer.get(row.video.influencerId) ?? new Map();
    byInfluencer.set(row.video.influencerId, own);
    const entry = own.get(row.city) ?? { country: row.country, views: 0 };
    entry.views += row.views;
    own.set(row.city, entry);
    cityTotals.set(row.city, (cityTotals.get(row.city) ?? 0) + row.views);
  }

  const campaignViews = [...cityTotals.values()].reduce((sum, v) => sum + v, 0);
  const influencers: InfluencerAttribution[] = shares.map((share, index) => {
    const own = [...(byInfluencer.get(share.influencerId) ?? new Map()).entries()].map(([city, entry]) => ({
      city,
      country: entry.country,
      views: entry.views,
      shareOfCity: entry.views / Math.max(1, cityTotals.get(city) ?? 0),
      isConverting: converting.has(city),
    }));
    const total = own.reduce((sum, c) => sum + c.views, 0);
    const usualShare = campaignViews ? total / campaignViews : 0;
    const bar = Math.max(MOSTLY_THEIRS, usualShare + ABOVE_USUAL_SHARE);
    const mostlyTheirs = own.filter((c) => c.shareOfCity >= bar).sort((a, b) => b.views - a.views);
    return {
      influencerId: share.influencerId,
      name: share.influencer.displayName ?? share.influencer.email,
      liftShare: share.liftShare,
      low: share.low,
      high: share.high,
      leadProbability: share.leadProbability,
      role: roleOf(index, share.liftShare),
      confidence: share.confidence,
      confidenceLevel: confidenceLevel(share.confidence),
      conversion: conversionOf(share.liftShare, usualShare),
      viewsShareOfCampaign: usualShare,
      convertingViewsShare: share.convertingViewsShare,
      totalViews: share.totalViews,
      topCities: own
        .sort((a, b) => b.views - a.views)
        .slice(0, TOP_CITIES)
        .map((c) => ({
          city: c.city,
          country: c.country,
          viewsShare: total ? c.views / total : 0,
          shareOfCity: c.shareOfCity,
          isConverting: c.isConverting,
        })),
      roseWhereMostlyThem: mostlyTheirs.filter((c) => c.isConverting).map((c) => c.city),
      flatWhereMostlyThem: mostlyTheirs.filter((c) => !c.isConverting).map((c) => c.city),
      source: share.source,
    };
  });

  const leader = influencers.find((i) => i.leadProbability >= ATTRIBUTION_LEAD_THRESHOLD);
  return {
    method: shares[0].method,
    cityLiftExplained: shares[0].cityLiftExplained,
    leaderId: leader?.influencerId ?? null,
    leadThreshold: ATTRIBUTION_LEAD_THRESHOLD,
    influencers,
  };
}
