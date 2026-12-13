/**
 * API CONTRACT between the screens (Job 1), the API routes (Job 2) and the integrations (Job 4).
 * Owner: Job 2. Change it only by telling the team: every screen and route imports these types.
 * Rule: every number shown in the UI travels with its `source`, so the UI can tag simulated data.
 */

export type DataSource = "kworb" | "chartex" | "tiktok" | "simulated" | "kaggle" | "spotify_charts";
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
  coverage: { countryCode: string; firstDay: string; lastDay: string; observedDays: number }[];
  keywordSource: "youtube_autocomplete" | null;
  countries: string[];
  keywords: string[];
}

// ---------- create campaign (POST /api/campaigns) ----------
export interface CreateCampaignRequest {
  songId?: string;
  title: string;
  songTitle: string;
  artist: string;
  start: string; // ISO date
  durationDays: number;
  targets: { metric: TargetMetric; goal: number }[]; // exactly 4, one per metric
  influencerEmails: string[];
}
export interface InviteLink {
  email: string;
  url: string;
  /** true when the invite email was handed to Gmail; false = not sent (no email set up, or it failed): copy the link from the screen. */
  emailSent: boolean;
}
export type AnalysisStatus = "waiting_for_charts" | "insufficient_history" | "insufficient_controls" |
  "waiting_for_social" | "timing_unclear" | "ready" | "failed";
export interface CreateCampaignResponse { analysisStatus?: AnalysisStatus; campaignId: string; hashtag: string; inviteLinks: InviteLink[] }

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
  analysisStatus?: AnalysisStatus;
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
  /** 0..1 of the analysis's bootstrap resamples that show more streams than without the campaign. */
  confidence?: number | null;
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

// ---------- verdict assessment (Job 4: POST /api/chat/assessment) ----------
export interface VerdictAssessmentRequest { campaignId: string; kind: VerdictKind }
/** The analyst's own text for verdict box 3. text is null when no LLM is configured: the UI keeps the rule's sentence. */
export interface VerdictAssessment { kind: VerdictKind; verdictComputedAt: string; text: string | null; threadId: string | null }

// ---------- chat history (Job 4: GET /api/chat/threads?campaignId=…, GET /api/chat/threads/[threadId]) ----------
export interface ChatThreadSummary { id: string; title: string; createdAt: string; messageCount: number }
export interface ChatMessageView {
  role: "user" | "assistant";
  content: string;
  quotedVerdictBox: string | null;
  createdAt: string;
}
export interface ChatThreadView { id: string; campaignId: string; title: string; createdAt: string; messages: ChatMessageView[] }

/** Summary the chatbot gets as context. Built from stored results only: the model never computes numbers. */
export interface CampaignSummaryForAI {
  campaign: { title: string; song: string; artist: string; start: string; durationDays: number; timeElapsedRatio: number };
  targets: TargetCard[];
  waves: WaveSummary[];
  lift: LiftRange | null;
  verdict: VerdictView | null;
  influencers: { joined: number; invited: number; videos: number };
  sources: DataSource[];
  /** Why a lift or verdict may be missing (live chart campaigns only). */
  analysisStatus?: AnalysisStatus;
  countryGeoLift?: CountryLiftSummary[];
}

// ---------- country geo-lift ML (GET /api/campaigns/[id]/geolift, Spotify comparison with country controls) ----------
export interface CountryDailyPoint {
  date: string; // ISO date (YYYY-MM-DD)
  tiktokViewsShare: number | null;
  tiktokViews: number | null;
  keywordSearches: number | null;
  spotifyStreams: number | null;
  spotifyRank: number | null;
  youtubeViews: number | null;
  youtubeSnapshot?: { views: number; rank: number | null; windowDays: number };
  youtubeRank: number | null;
  counterfactualStreams: number | null;
  predictedExtraStreams: number | null;
  isAnomaly: boolean;
  source: DataSource;
}

export interface CountryLiftSummary {
  country: string;
  countryCode: string; // RO, AT, DE, ES, IT, GB, FR, US, NL, BE, IE
  tiktokViewsShare: number | null;
  totalTiktokViews: number | null;
  totalKeywordSearches: number | null;
  topKeywords: string[];
  keywordSource?: "youtube_autocomplete" | null;
  observedDays?: number;
  controlIds?: string[];
  spotifyExtraPerDay: number;
  youtubeExtraPerDay: number | null;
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
  analysisStatus?: AnalysisStatus;
  campaignEndExclusive?: string;
  spotifyThrough?: string | null;
  marketStatus?: Record<string, AnalysisStatus>;
  campaignId: string;
  campaignStart: string;
  method: string;
  totalPanelObservations: number;
  countries: CountryLiftSummary[];
  dailyByCountry: Record<string, CountryDailyPoint[]>;
  productionSourcesNote: string;
  /** Which influencer's city reach lines up with where the city lift happened (MVP-17). */
  attribution: CampaignAttributionView | null;
}

/** One city in one influencer's reach: how much of their views it holds and how much of the city's views were theirs. */
export interface InfluencerCityReach {
  city: string;
  country: string;
  viewsShare: number;     // 0..1 of this influencer's campaign views
  shareOfCity: number;    // 0..1 of the city's campaign views that were this influencer's
  isConverting: boolean;
  /** false when the song has no chart data there: neither converting nor flat, just not measured. */
  isMeasured?: boolean;
}

/** A share of the campaign's city lift with a range: never a stream count per clip or per person. */
export interface InfluencerAttribution {
  influencerId: string;
  name: string;
  liftShare: number;            // 0..1
  low: number;
  high: number;
  leadProbability: number;      // 0..1 of resamples where this influencer explains the most
  role: AttributionRole;
  /** 0..1 of resamples that give them the same role; the level is the rule applied to it. */
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  conversion: InfluencerConversion;
  viewsShareOfCampaign: number; // 0..1 of all the campaign's city views
  convertingViewsShare: number; // 0..1 of their views seen in cities that converted
  totalViews: number;
  topCities: InfluencerCityReach[];
  /** Converting cities where most views were theirs: the cities that tell influencers apart. */
  roseWhereMostlyThem: string[];
  /** Cities that did not convert although most views there were theirs. */
  flatWhereMostlyThem: string[];
  source: DataSource;
}

export type AttributionRole = "led" | "helped" | "little";
export type ConfidenceLevel = "high" | "medium" | "low";
/** How much of the city lift their views turned into: five levels from the share, one lower when views were mostly wasted. */
export type InfluencerConversion = "very_high" | "high" | "medium" | "low" | "very_low";

export interface CampaignAttributionView {
  method: string;
  /** 0..1 R^2: how much of the differences in city lift the influencers' reach explains. */
  cityLiftExplained: number;
  /** Set when one influencer leads in at least ATTRIBUTION_LEAD_THRESHOLD of the resamples. */
  leaderId: string | null;
  leadThreshold: number;
  /** converting: the clear country lift is split. small_gains: no country rose clearly, so the small daily gains in
   *  the charted countries are split instead; weak evidence, no leader is named. */
  basis: "converting" | "small_gains";
  influencers: InfluencerAttribution[];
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
