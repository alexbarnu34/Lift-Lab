import type {
  CampaignDashboard,
  CampaignListItem,
  CampaignSummaryForAI,
  VerdictView,
} from "@/lib/contracts";
import { calculateTargetStatus } from "@/lib/domain/targetStatus";

// Placeholder data so screens render without a database. Everything is labelled source "simulated".
// TODO(Job2): remove once the demo database is seeded (MVP-14).

export const simulated_campaigns: CampaignListItem[] = [
  {
    id: "demo-1",
    title: "Summer push",
    songTitle: "Demo Song",
    artist: "Demo Artist",
    start: "2026-12-01",
    durationDays: 14,
    isSeeded: true,
  },
  {
    id: "demo-2",
    title: "Winter teaser",
    songTitle: "Demo Song 2",
    artist: "Demo Artist",
    start: "2026-11-01",
    durationDays: 10,
    isSeeded: true,
  },
];

const goals = { influencers_joined: 5, campaign_views: 100000, sound_creates: 300, extra_streams: 20000 } as const;
const currents = { influencers_joined: 3, campaign_views: 120000, sound_creates: 150, extra_streams: null } as const;

export const simulated_dashboard: CampaignDashboard = {
  campaign: { ...simulated_campaigns[0], hashtag: "#liftlab_demo1" },
  influencers: [
    {
      influencerId: "inf-1",
      displayName: "Creator One",
      email: "one@example.com",
      status: "joined",
      videos: [
        {
          id: "vid-1",
          shareUrl: "https://www.tiktok.com/@example/video/1",
          description: "Dancing to the demo song #liftlab_demo1",
          postedAt: "2026-12-02",
          views: { value: 54000, source: "simulated" },
          likes: { value: 4100, source: "simulated" },
          comments: { value: 210, source: "simulated" },
          shares: { value: 95, source: "simulated" },
        },
      ],
    },
    { influencerId: "inf-2", displayName: null, email: "two@example.com", status: "invited", videos: [] },
  ],
  targets: (Object.keys(goals) as (keyof typeof goals)[]).map((metric) => ({
    metric,
    goal: goals[metric],
    current: { value: currents[metric], source: "simulated" },
    status: calculateTargetStatus(goals[metric], currents[metric]),
  })),
  waves: [{ date: "2026-12-04", size: 3, timing: "followed" }],
  timeElapsedRatio: 0.5,
  isFinished: false,
};

export const simulated_verdict: VerdictView = {
  kind: "intermediate",
  computedAt: "2026-12-08T10:00:00Z",
  socialSize: "3 of 5 influencers joined, 120000 views so far (simulated).",
  conversion: { extraStreamsPerDay: 850, low: 300, high: 1400, noClearEffect: false, source: "simulated" },
  situation: "scale",
  recommendation: "A clear effect: repeat the campaign at a larger size.",
};

export const simulated_summary: CampaignSummaryForAI = {
  campaign: {
    title: simulated_dashboard.campaign.title,
    song: simulated_dashboard.campaign.songTitle,
    artist: simulated_dashboard.campaign.artist,
    start: simulated_dashboard.campaign.start,
    durationDays: simulated_dashboard.campaign.durationDays,
    timeElapsedRatio: simulated_dashboard.timeElapsedRatio,
  },
  targets: simulated_dashboard.targets,
  waves: simulated_dashboard.waves,
  lift: simulated_verdict.conversion,
  verdict: simulated_verdict,
  influencers: { joined: 1, invited: 1, videos: 1 },
  sources: ["simulated"],
};
