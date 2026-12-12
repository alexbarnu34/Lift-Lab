/**
 * API CONTRACT between the screens (Job 1), the API routes (Job 2) and the integrations (Job 4).
 * Owner: Job 2. Change it only by telling the team: every screen and route imports these types.
 * Rule: every number shown in the UI travels with its `source`, so the UI can tag simulated data.
 */

export type DataSource = "kworb" | "chartex" | "tiktok" | "simulated";
export type TargetMetric = "influencers_joined" | "campaign_views" | "sound_creates" | "extra_streams";
export type TargetStatus = "not_started" | "in_progress" | "completed";
export type InviteStatus = "invited" | "joined";
export type Situation = "boost" | "stop_change" | "scale" | "cut";
export type VerdictKind = "intermediate" | "final";
export type TimingResult = "followed" | "came_first" | "no_change";

export interface SourcedNumber {
  value: number | null; // null = no data yet (never a guessed number)
  source: DataSource;
}

// ---------- auth ----------
export interface LoginRequest { email: string; password: string }
export interface SessionUser { id: string; email: string; labelName: string }

// ---------- sidebar ----------
export interface CampaignListItem {
  id: string;
  title: string;
  songTitle: string;
  artist: string;
  start: string; // ISO date
  durationDays: number;
  isSeeded: boolean;
}

// ---------- one campaign (GET /api/campaigns/[id]) ----------
export type CampaignDetail = CampaignListItem & { hashtag: string };

// ---------- song catalog search (GET /api/songs?q=...) ----------
export interface CatalogSongItem {
  id: string;
  title: string;
  artist: string;
  spotifyId: string | null;
  countries: string[];
  keywords: string[];
}

// ---------- create campaign (POST /api/campaigns) ----------
export interface CreateCampaignRequest {
  title: string;
  songTitle: string;
  artist: string;
  start: string; // ISO date
  durationDays: number;
  targets: { metric: TargetMetric; goal: number }[]; // exactly 4, one per metric
  influencerEmails: string[];
}
export interface InviteLink { email: string; url: string }
export interface CreateCampaignResponse { campaignId: string; hashtag: string; inviteLinks: InviteLink[] }

// ---------- dashboard (GET /api/campaigns/[id]/dashboard) ----------
export interface VideoSummary {
  id: string;
  shareUrl: string;
  description: string;
  postedAt: string;
  views: SourcedNumber;
  likes: SourcedNumber;
  comments: SourcedNumber;
  shares: SourcedNumber;
}
export interface InfluencerRow {
  influencerId: string;
  displayName: string | null;
  email: string;
  status: InviteStatus;
  videos: VideoSummary[]; // filtered by the campaign hashtag
}
export interface TargetCard {
  metric: TargetMetric;
  goal: number;
  current: SourcedNumber;
  status: TargetStatus; // calculated by lib/domain/targetStatus.ts, never stored
}
export interface WaveSummary { date: string; size: number; timing: TimingResult | null }
export interface CampaignDashboard {
  campaign: CampaignListItem & { hashtag: string };
  influencers: InfluencerRow[];
  targets: TargetCard[];
  waves: WaveSummary[];
  timeElapsedRatio: number; // 0..1, share of the campaign time that has passed
  isFinished: boolean;
}

// ---------- verdict (GET /api/campaigns/[id]/verdict?kind=intermediate|final) ----------
export interface LiftRange {
  extraStreamsPerDay: number;
  low: number;
  high: number;
  noClearEffect: boolean; // true when the range includes 0
  source: DataSource;
}
export interface VerdictView {
  kind: VerdictKind;
  computedAt: string;
  socialSize: string; // box 1
  conversion: LiftRange; // box 2
  situation: Situation; // box 3
  recommendation: string; // box 3 sentence
}

// ---------- influencer flow ----------
export interface InviteInfo {
  campaignTitle: string;
  songTitle: string;
  artist: string;
  labelName: string;
  status: InviteStatus;
  /** The TikTok fields we read, shown on the consent screen (MVP-12). */
  dataWeRead: string[];
}

// ---------- chatbot (POST /api/chat) ----------
export interface ChatRequest {
  campaignId: string;
  threadId?: string;
  message: string;
  quotedVerdictBox?: string; // text of the verdict box the user clicked "reply" on
}
export interface ChatResponse { threadId: string; answer: string; usedSimulatedData: boolean }

/** Summary the chatbot gets as context. Built from stored results only: the model never computes numbers. */
export interface CampaignSummaryForAI {
  campaign: { title: string; song: string; artist: string; start: string; durationDays: number; timeElapsedRatio: number };
  targets: TargetCard[];
  waves: WaveSummary[];
  lift: LiftRange | null;
  verdict: VerdictView | null;
  influencers: { joined: number; invited: number; videos: number };
  sources: DataSource[];
  countryGeoLift?: CountryLiftSummary[];
}

// ---------- country geo-lift ML (GET /api/campaigns/[id]/geolift, 1-year Spotify Top 200 + YouTube Top 100 + Keywords) ----------
export interface CountryDailyPoint {
  date: string; // ISO date (YYYY-MM-DD)
  tiktokViewsShare: number;
  tiktokViews: number;
  keywordSearches: number;
  spotifyStreams: number | null;
  spotifyRank: number | null;
  youtubeViews: number | null;
  youtubeRank: number | null;
  counterfactualStreams: number;
  predictedExtraStreams: number;
  isAnomaly: boolean;
  source: DataSource;
}

export interface CountryLiftSummary {
  country: string;
  countryCode: string; // RO, AT, DE, ES, IT, GB, FR, US, NL, BE, IE
  tiktokViewsShare: number;
  totalTiktokViews: number;
  totalKeywordSearches: number;
  topKeywords: string[];
  spotifyExtraPerDay: number;
  youtubeExtraPerDay: number;
  extraStreamsPerDay: number;
  low: number;
  high: number;
  liftPercent: number;
  isConverting: boolean;
  anomalyDays: number;
  method: string;
  source: DataSource;
}

export interface CampaignGeoLiftView {
  campaignId: string;
  campaignStart: string;
  method: string;
  totalPanelObservations: number;
  countries: CountryLiftSummary[];
  dailyByCountry: Record<string, CountryDailyPoint[]>;
  productionSourcesNote: string;
}

export const TIKTOK_FIELDS_WE_READ = [
  "video_description",
  "create_time",
  "view_count",
  "like_count",
  "comment_count",
  "share_count",
  "share_url",
] as const;
