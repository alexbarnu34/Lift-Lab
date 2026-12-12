import type { VerdictKind, VerdictView } from "@/lib/contracts";
import { db } from "@/lib/db";
import { isNoClearEffect } from "@/lib/domain/lift";
import { NotFoundError } from "@/lib/errors";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";
import { findStreamSource } from "@/lib/sources";

/**
 * The latest stored verdict of this kind. Evaluated automatically in the cloud via the exported
 * scikit-learn GradientBoostingRegressor + DiD bootstrap if no verdict is stored yet.
 */
export async function getLatestVerdict(ownerId: string, campaignId: string, kind: VerdictKind): Promise<VerdictView> {
  const campaign = await db.campaign.findFirst({ where: { id: campaignId, ownerId }, select: { songId: true, isSeeded: true } });
  if (!campaign) throw new NotFoundError("Campaign not found");
  let verdict = await db.verdict.findFirst({
    where: { campaignId, kind },
    orderBy: { computedAt: "desc" },
    include: { liftEstimate: true },
  });
  if (!verdict) {
    await runCloudCampaignAnalysis(campaignId);
    verdict = await db.verdict.findFirst({
      where: { campaignId, kind },
      orderBy: { computedAt: "desc" },
      include: { liftEstimate: true },
    });
  }
  if (!verdict) throw new NotFoundError(`No ${kind} verdict yet for this campaign`);
  const lift = verdict.liftEstimate;
  return {
    kind: verdict.kind,
    computedAt: verdict.computedAt.toISOString(),
    socialSize: verdict.socialSize,
    conversion: {
      extraStreamsPerDay: lift.extraStreamsPerDay,
      low: lift.low,
      high: lift.high,
      noClearEffect: isNoClearEffect(lift.low, lift.high),
      confidence: lift.positiveShare,
      source: await findStreamSource(campaign.songId, campaign.isSeeded),
    },
    situation: verdict.situation,
    recommendation: verdict.reason,
  };
}
