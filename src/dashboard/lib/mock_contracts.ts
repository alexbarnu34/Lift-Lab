// mock_ fixtures that follow lib/contracts.ts, so Job 1 can build screens before the API is live.
// Simulated, hand-written UI fixtures only: real demo rows come from Job 3's simulator through the ports.
import type { CampaignDashboard, CampaignListItem, InviteView, VerdictView } from "./contracts";

export const mock_campaignList: CampaignListItem[] = [
  { id: "mock-running", title: "Iarna pe TikTok", songTitle: "Simulated Song A", artist: "Simulated Artist", phase: "running", isSimulated: true },
  { id: "mock-ended", title: "Lansare toamnă", songTitle: "Simulated Song B", artist: "Simulated Artist", phase: "ended", isSimulated: true },
];

export const mock_dashboard: CampaignDashboard = {
  id: "mock-running",
  title: "Iarna pe TikTok",
  hashtag: "iarnapetiktok",
  song: { title: "Simulated Song A", artist: "Simulated Artist" },
  isSimulated: true,
  timeline: { start: "2026-12-01", end: "2026-12-21", today: "2026-12-12", daysElapsed: 12, durationDays: 21, phase: "running" },
  influencers: [
    {
      id: "mock-inf-1",
      email: "creator1@example.com",
      displayName: "Simulated Creator 1",
      status: "joined",
      joinedAt: "2026-12-02T10:00:00.000Z",
      videos: [
        {
          id: "mock-vid-1",
          postedAt: "2026-12-03T18:00:00.000Z",
          shareUrl: "https://www.tiktok.com/",
          description: "#iarnapetiktok simulated clip",
          views: { value: 184000, source: "simulated" },
          likes: { value: 12400, source: "simulated" },
        },
      ],
    },
    { id: "mock-inf-2", email: "creator2@example.com", displayName: null, status: "invited", joinedAt: null, videos: [] },
  ],
  targets: [
    { metric: "influencers_joined", goal: 5, current: { value: 1, source: "app" }, status: "in_progress" },
    { metric: "campaign_views", goal: 500000, current: { value: 184000, source: "simulated" }, status: "in_progress" },
    { metric: "sound_creates", goal: 2000, current: { value: 2350, source: "simulated" }, status: "completed" },
    { metric: "extra_streams", goal: 3000, current: { value: 0, source: "simulated" }, status: "not_started" },
  ],
  hasIntermediateVerdict: true,
  hasFinalVerdict: false,
};

export const mock_verdict: VerdictView = {
  id: "mock-verdict-1",
  campaignId: "mock-running",
  kind: "intermediate",
  computedAt: "2026-12-12T06:00:00.000Z",
  isSimulated: true,
  socialSize: { level: "big", waves: { value: 3, source: "simulated" }, totalViews: { value: 184000, source: "simulated" } },
  conversion: {
    extraStreamsPerDay: { value: 2100, source: "simulated" },
    low: 900,
    high: 3300,
    noClearEffect: false,
    method: "did_log_bootstrap_1000",
    controlSongs: [
      { title: "Simulated Control 1", artist: "Simulated Artist", isWeak: false },
      { title: "Simulated Control 2", artist: "Simulated Artist", isWeak: true },
    ],
  },
  recommendation: { situation: "boost", reason: "Big on TikTok and streams rose after each wave: put more budget behind it." },
};

export const mock_invite: InviteView = {
  token: "mock-token",
  campaignTitle: "Iarna pe TikTok",
  labelName: "Demo Label",
  song: { title: "Simulated Song A", artist: "Simulated Artist" },
  hashtag: "iarnapetiktok",
  status: "invited",
  fieldsWeRead: [
    "Your TikTok ID (open_id) and display name",
    "For your videos: ID, post date, description, share link",
    "For your videos: view, like, comment and share counts",
  ],
};
