import type { CampaignDashboard, CampaignSummaryForAI, DataSource, LiftRange, VerdictView } from "@/lib/contracts";
import { getCampaignDashboard } from "@/lib/dashboard";
import { NotFoundError } from "@/lib/errors";
import { getLatestVerdict } from "@/lib/verdicts";

/**
 * Owner: Job 4. The chatbot's context is built from the SAME readers as the dashboard and verdict routes
 * (Job 2's lib/dashboard.ts and lib/verdicts.ts), so the chatbot can only repeat numbers the label sees.
 */

export async function loadCampaignSummary(ownerId: string, campaignId: string, now: Date): Promise<CampaignSummaryForAI> {
  const dashboard = await getCampaignDashboard(ownerId, campaignId, now);
  const verdict = await findVerdict(ownerId, campaignId, dashboard.isFinished);
  return toCampaignSummary(dashboard, verdict);
}

/** The final verdict once the campaign is over, otherwise the latest intermediate one; null when none is stored. */
async function findVerdict(ownerId: string, campaignId: string, isFinished: boolean): Promise<VerdictView | null> {
  const kinds = isFinished ? (["final", "intermediate"] as const) : (["intermediate"] as const);
  for (const kind of kinds) {
    try {
      return await getLatestVerdict(ownerId, campaignId, kind);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }
  return null;
}

export function toCampaignSummary(dashboard: CampaignDashboard, verdict: VerdictView | null): CampaignSummaryForAI {
  const lift = verdict ? roundLift(verdict.conversion) : null;
  const joined = dashboard.influencers.filter((row) => row.status === "joined").length;
  return {
    campaign: {
      title: dashboard.campaign.title,
      song: dashboard.campaign.songTitle,
      artist: dashboard.campaign.artist,
      start: dashboard.campaign.start.slice(0, 10),
      durationDays: dashboard.campaign.durationDays,
      timeElapsedRatio: Math.round(dashboard.timeElapsedRatio * 1000) / 1000,
    },
    targets: dashboard.targets,
    waves: dashboard.waves,
    lift,
    verdict: verdict && lift ? { ...verdict, conversion: lift } : verdict,
    influencers: {
      joined,
      invited: dashboard.influencers.length - joined,
      videos: dashboard.influencers.reduce((total, row) => total + row.videos.length, 0),
    },
    ...(dashboard.analysisStatus ? { analysisStatus: dashboard.analysisStatus } : {}),
    sources: uniqueSources([...dashboard.targets.map((target) => target.current.source), ...(lift ? [lift.source] : [])]),
  };
}

/** Whole streams: otherwise the model would round "2110.287" itself, which reads as a number we never stored. */
function roundLift(lift: LiftRange): LiftRange {
  return { ...lift, extraStreamsPerDay: Math.round(lift.extraStreamsPerDay), low: Math.round(lift.low), high: Math.round(lift.high) };
}

function uniqueSources(sources: DataSource[]): DataSource[] {
  return [...new Set(sources)];
}
