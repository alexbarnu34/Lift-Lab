import type { CampaignDashboard, CampaignGeoLiftView, ChatThreadSummary, VerdictKind, VerdictView } from "@/lib/contracts";

// What this browser tab has already loaded for each campaign. Moving between a campaign's tabs (overview, cities,
// chats) shows it at once, and the page refreshes it quietly in the background (stale while revalidate).
// It lives only as long as the tab: a reload always reads fresh data.
const dashboards = new Map<string, CampaignDashboard>();
const geoLifts = new Map<string, CampaignGeoLiftView>();
const verdicts = new Map<string, VerdictView>();
const chats = new Map<string, ChatThreadSummary[]>();

export const cachedDashboard = (campaignId: string) => dashboards.get(campaignId);
export const rememberDashboard = (campaignId: string, value: CampaignDashboard) => void dashboards.set(campaignId, value);

export const cachedGeoLift = (campaignId: string) => geoLifts.get(campaignId);
export const rememberGeoLift = (campaignId: string, value: CampaignGeoLiftView) => void geoLifts.set(campaignId, value);

export const cachedVerdict = (campaignId: string, kind: VerdictKind) => verdicts.get(`${campaignId}:${kind}`);
export const rememberVerdict = (campaignId: string, kind: VerdictKind, value: VerdictView) =>
  void verdicts.set(`${campaignId}:${kind}`, value);

export const cachedChats = (campaignId: string) => chats.get(campaignId);
export const rememberChats = (campaignId: string, value: ChatThreadSummary[]) => void chats.set(campaignId, value);
