// API contract between Job 2 (routes) and Job 1 (screens) / Job 4 (chat, TikTok).
// Owner: Job 2. Change it only by telling everyone in the team chat.
// Rules carried into the types:
//  - every number shown carries its source (Sourced<T>), so the UI can tag simulated data;
//  - target status is calculated by the API, never stored;
//  - lift is a range, never a per-clip stream count.
// Dates are ISO strings: "YYYY-MM-DD" for days, full ISO for instants.

export type DataSource = "kworb" | "chartex" | "tiktok" | "simulated" | "app";

export interface Sourced<T> {
  value: T;
  source: DataSource;
}

export type IsoDate = string; // "2026-12-12"
export type IsoDateTime = string; // "2026-12-12T08:30:00.000Z"

// ---------- Errors (every route) ----------

export type ApiErrorCode =
  | "unauthorized"
  | "not_found"
  | "invalid_input"
  | "hashtag_taken"
  | "no_verdict_yet"
  | "internal";

export interface ApiError {
  error: { code: ApiErrorCode; message: string };
}

// ---------- Auth ----------
// POST /api/auth/login   body LoginRequest  -> 200 SessionUser (sets httpOnly cookie) | 401 ApiError
// POST /api/auth/logout                     -> 204
// GET  /api/auth/me                         -> 200 SessionUser | 401 ApiError

export interface LoginRequest {
  email: string;
  password: string;
}

export interface SessionUser {
  id: string;
  email: string;
  labelName: string;
}

// ---------- Campaigns ----------
// GET  /api/campaigns              -> 200 CampaignListItem[]   (sidebar, newest first)
// POST /api/campaigns   body CreateCampaignRequest -> 201 CreateCampaignResponse | 400/409 ApiError
// GET  /api/campaigns/:id          -> 200 CampaignDashboard | 404 ApiError

export type CampaignPhase = "upcoming" | "running" | "ended";

export interface CampaignListItem {
  id: string;
  title: string;
  songTitle: string;
  artist: string;
  phase: CampaignPhase;
  isSimulated: boolean;
}

export type TargetMetric =
  | "influencers_joined"
  | "campaign_views"
  | "sound_creates"
  | "extra_streams";

export interface CreateCampaignRequest {
  title: string;
  songTitle: string;
  artist: string;
  hashtag: string; // with or without '#'; stored lowercase without it
  start: IsoDate;
  durationDays: number; // 1..90
  targets: Record<TargetMetric, number>; // all 4 goals required
  influencerEmails: string[];
}

export interface InviteLink {
  email: string;
  url: string; // absolute, e.g. https://lift-lab.vercel.app/invite/<token>
}

export interface CreateCampaignResponse {
  campaign: CampaignListItem;
  inviteLinks: InviteLink[];
}

// ---------- Dashboard ----------

export type TargetStatus = "not_started" | "in_progress" | "completed";

export interface TargetCard {
  metric: TargetMetric;
  goal: number;
  // influencers_joined: count; campaign_views: sum of latest views of campaign videos;
  // sound_creates: TikTok creates of the song since start; extra_streams: latest lift estimate, per day.
  current: Sourced<number>;
  status: TargetStatus;
}

export interface VideoSummary {
  id: string;
  postedAt: IsoDateTime;
  shareUrl: string;
  description: string;
  views: Sourced<number>;
  likes: Sourced<number>;
}

export interface InfluencerRow {
  id: string;
  email: string;
  displayName: string | null; // only after TikTok consent
  status: "invited" | "joined";
  joinedAt: IsoDateTime | null;
  videos: VideoSummary[]; // only videos with the campaign hashtag
}

export interface CampaignTimeline {
  start: IsoDate;
  end: IsoDate; // start + durationDays - 1
  today: IsoDate;
  daysElapsed: number; // 0 before start, durationDays after end
  durationDays: number;
  phase: CampaignPhase;
}

export interface CampaignDashboard {
  id: string;
  title: string;
  hashtag: string;
  song: { title: string; artist: string };
  isSimulated: boolean;
  timeline: CampaignTimeline;
  influencers: InfluencerRow[];
  targets: TargetCard[]; // always 4, in TargetMetric order
  hasIntermediateVerdict: boolean;
  hasFinalVerdict: boolean; // when true, the UI shows the verdict automatically
}

// ---------- Verdict ----------
// GET /api/campaigns/:id/verdict?kind=intermediate|final -> 200 VerdictView | 404 ApiError("no_verdict_yet")
// HACKATHON SHORTCUT: intermediate verdicts are precomputed by Job 3; proper fix is a live Python job.

export type Situation = "boost" | "stop_change" | "scale" | "cut";
export type VerdictBoxId = "social_size" | "conversion" | "recommendation";

export interface VerdictView {
  id: string;
  campaignId: string;
  kind: "intermediate" | "final";
  computedAt: IsoDateTime;
  isSimulated: boolean;
  socialSize: {
    level: "big" | "small"; // follows from the situation
    waves: Sourced<number>;
    totalViews: Sourced<number>;
  };
  conversion: {
    extraStreamsPerDay: Sourced<number>;
    low: number;
    high: number;
    noClearEffect: boolean; // true when low <= 0 <= high
    method: string; // e.g. "did_log_bootstrap_1000"
    controlSongs: { title: string; artist: string; isWeak: boolean }[];
  };
  recommendation: {
    situation: Situation;
    reason: string;
  };
}

// ---------- Invites (influencer side, no label login) ----------
// GET /api/invites/:token -> 200 InviteView | 404 ApiError
// Marking an invite as joined is NOT an HTTP route: Job 4's TikTok callback calls
// markInviteJoined() from lib/invites.ts on the server.

export interface InviteView {
  token: string;
  campaignTitle: string;
  labelName: string;
  song: { title: string; artist: string };
  hashtag: string;
  status: "invited" | "joined";
  // Shown on the consent screen: exactly what we read from TikTok.
  fieldsWeRead: string[];
}

// ---------- Chat (Job 4 owns the route; types shared here) ----------
// POST /api/chat body ChatRequest -> streamed text/plain answer

export interface ChatRequest {
  campaignId: string;
  threadId?: string;
  message: string;
  quotedVerdictBox?: VerdictBoxId;
}
