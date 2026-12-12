import type { CampaignGeoLiftView } from "@/lib/contracts";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";

export async function getCampaignGeoLift(ownerId: string, campaignId: string): Promise<CampaignGeoLiftView> {
  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, ownerId }, select: { start: true, isSeeded: true },
  });
  if (!campaign) throw new NotFoundError("Campaign not found");
  if (!campaign.isSeeded) {
    return (await runCloudCampaignAnalysis(campaignId)).geo;
  }

  const estimates = await db.countryLiftEstimate.findMany({
    where: { campaignId, source: "simulated" }, orderBy: { extraStreamsPerDay: "desc" },
  });
  const days = await db.simulatedCountryDay.findMany({ where: { campaignId }, orderBy: { date: "asc" } });
  const dailyByCountry: CampaignGeoLiftView["dailyByCountry"] = {};
  for (const day of days) {
    (dailyByCountry[day.countryCode] ??= []).push({
      date: day.date.toISOString().slice(0, 10), tiktokViewsShare: day.share, tiktokViews: day.views,
      spotifyStreams: day.streams, spotifyRank: null, youtubeViews: null, youtubeRank: null, keywordSearches: null,
      counterfactualStreams: day.baseline, predictedExtraStreams: day.extra, isAnomaly: day.anomaly, source: "simulated",
    });
  }
  return {
    campaignId, campaignStart: campaign.start.toISOString().slice(0, 10),
    method: estimates[0]?.method ?? "simulated", totalPanelObservations: days.length,
    countries: estimates.map(({ id, computedAt, campaignId: _, ...r }) => ({
      ...r, topKeywords: [], totalKeywordSearches: null, youtubeExtraPerDay: null,
    })),
    dailyByCountry, productionSourcesNote: "Simulated scenario. No observed platform geography.",
    // Demo-simulator campaigns (is_seeded) keep no per-video audience, so there is no attribution to show.
    attribution: null,
  };
}
