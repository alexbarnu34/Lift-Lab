import type { VerdictKind, VerdictView } from "@/lib/contracts";
import { db } from "@/lib/db";
import { isNoClearEffect } from "@/lib/domain/lift";
import { NotFoundError } from "@/lib/errors";
import { runCloudCampaignAnalysis } from "@/lib/ml/cloudAnalyzer";
import { findStreamSource } from "@/lib/sources";

/** Refresh live evidence on demand. Seeded simulations keep their original checkpoints. */
export async function getLatestVerdict(ownerId: string, campaignId: string, kind: VerdictKind): Promise<VerdictView> {
  const campaign = await db.campaign.findFirst({ where: { id: campaignId, ownerId }, select: { songId: true, isSeeded: true } });
  if (!campaign) throw new NotFoundError("Campaign not found");
  let analyzedSource;
  if (!campaign.isSeeded) {
    const analysis = await runCloudCampaignAnalysis(campaignId);
    if (analysis.status !== "ready") throw new NotFoundError(analysis.status);
    analyzedSource = analysis.streamSource;
  }
  const verdict = await db.verdict.findFirst({
    where: { campaignId, kind },
    orderBy: { computedAt: "desc" },
    include: { liftEstimate: true },
  });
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
      source: analyzedSource ?? await findStreamSource(campaign.songId, campaign.isSeeded),
    },
    situation: verdict.situation,
    recommendation: verdict.reason,
  };
}
