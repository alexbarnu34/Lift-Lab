"""Builds the whole simulated demo world in memory, through the ports (MVP-14).

This is a job module: it is where the simulated adapters are chosen. Fixed seed, fixed dates, no clock.
Dates are anchored so DATA_END matches the Hackstage demo window (12-13 Dec 2026):
- Campaign A is finished (1 Nov - 22 Nov 2026) -> scale verdict (big reach, clear conversion).
- Campaign B is running live (~50% elapsed on 12 Dec 2026) -> boost verdict (small reach so far, converting).
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from lift_lab.adapters.simulated import (
    PlantedLift,
    SimulatedCityPanelSource,
    SimulatedSoundUsageSource,
    SimulatedStreamSource,
    SimulatedVideo,
    SimulatedVideoCityViewsSource,
    SimulatedVideoStatsSource,
    daily_views_from_snapshots,
    daily_views_per_video,
    sum_city_views_by_day,
)
from lift_lab.analysis.lift import detect_weak_control
from lift_lab.jobs.run_analysis import AnalysisResult, analyse_campaign
from lift_lab.ports import DailyCityInputRow, DailySoundUsageRow, DailyStreamRow, VideoCityViewRow, VideoSnapshotRow

SEED = 42
DATA_START = date(2026, 10, 14)
DATA_END = date(2026, 12, 12)  # 60 days; "today" of the hackathon demo
RO_TOP200_FLOOR = 4_400  # below this daily stream count a song drops off the RO Top 200 (missing row, never zero)
_NAMESPACE = uuid.UUID("11111111-2222-3333-4444-555555555555")


def stable_id(name: str) -> str:
    """Same name, same id, so reseeding gives the same rows."""
    return uuid.uuid5(_NAMESPACE, name).hex[:25]


@dataclass(frozen=True)
class SongRecord:
    id: str
    title: str
    artist: str


@dataclass(frozen=True)
class ControlSongRecord:
    song_id: str
    reason: str
    is_weak: bool


@dataclass(frozen=True)
class CampaignRecord:
    id: str
    song_id: str
    title: str
    hashtag: str
    start: date
    duration_days: int
    is_finished: bool
    targets: tuple[tuple[str, float], ...]
    planted_lift: PlantedLift

    @property
    def end(self) -> date:
        return self.start + timedelta(days=self.duration_days)

    @property
    def midpoint(self) -> date:
        return self.start + timedelta(days=max(4, self.duration_days // 2))

    @property
    def analysis_end(self) -> date:
        return self.end if self.is_finished else DATA_END


@dataclass(frozen=True)
class InfluencerRecord:
    id: str
    email: str
    display_name: str | None
    tiktok_open_id: str | None


@dataclass(frozen=True)
class InviteRecord:
    campaign_id: str
    influencer_id: str
    status: str
    token: str
    invited_at: datetime
    joined_at: datetime | None


@dataclass(frozen=True)
class VideoRecord:
    id: str
    tiktok_video_id: str
    influencer_id: str
    campaign_id: str
    posted_at: datetime
    share_url: str
    description: str


@dataclass(frozen=True)
class DemoDataset:
    label_user_id: str
    songs: list[SongRecord]
    control_song_ids: list[str]
    controls_by_campaign: dict[str, list[ControlSongRecord]]
    stream_rows: dict[str, list[DailyStreamRow]]
    usage_rows: dict[str, list[DailySoundUsageRow]]
    campaigns: list[CampaignRecord]
    influencers: list[InfluencerRecord]
    invites: list[InviteRecord]
    videos: list[VideoRecord]
    snapshots: dict[str, list[VideoSnapshotRow]]  # by tiktok_video_id
    city_rows: dict[str, list[DailyCityInputRow]]  # by campaign_id
    video_city_rows: dict[str, list[VideoCityViewRow]]  # by tiktok_video_id

    def influencer_by_video(self, campaign_id: str) -> dict[str, str]:
        return {v.tiktok_video_id: v.influencer_id for v in self.campaign_videos(campaign_id)}

    def campaign_video_city_rows(self, campaign_id: str) -> list[VideoCityViewRow]:
        return [r for v in self.campaign_videos(campaign_id) for r in self.video_city_rows[v.tiktok_video_id]]

    def song(self, song_id: str) -> SongRecord:
        return next(s for s in self.songs if s.id == song_id)

    def campaign_videos(self, campaign_id: str) -> list[VideoRecord]:
        return [v for v in self.videos if v.campaign_id == campaign_id]

    def campaign_controls(self, campaign_id: str) -> list[ControlSongRecord]:
        return self.controls_by_campaign[campaign_id]


_TARGETS_A = (
    ("influencers_joined", 3.0),
    ("campaign_views", 250_000.0),
    ("sound_creates", 1_500.0),
    ("extra_streams", 40_000.0),
)
_TARGETS_B = (
    ("influencers_joined", 3.0),
    ("campaign_views", 150_000.0),
    ("sound_creates", 1_000.0),
    ("extra_streams", 25_000.0),
)
_CONTROL_BASELINES = {
    "control-1": 8_500.0,
    "control-2": 12_000.0,
    "control-3": 4_900.0,  # occasionally dips below RO_TOP200_FLOOR -> realistic missing chart days
    "control-4": 9_500.0,  # receives an unrelated TikTok spike in Nov -> flagged is_weak on Campaign A
}


def build_demo_dataset() -> DemoDataset:
    song_a, song_b = stable_id("song-campaign-a"), stable_id("song-campaign-b")
    controls = {stable_id(name): base for name, base in _CONTROL_BASELINES.items()}
    weak_control_id = stable_id("control-4")

    songs = [
        SongRecord(song_a, "Noapte Alba (simulated)", "Demo Artist RO"),
        SongRecord(song_b, "Ultimul Tren (simulated)", "Demo Artist RO"),
    ]
    songs += [
        SongRecord(stable_id(name), f"Control Song {idx} (simulated)", "Various RO")
        for idx, name in enumerate(_CONTROL_BASELINES, 1)
    ]

    campaigns = [
        CampaignRecord(
            id=stable_id("campaign-a"),
            song_id=song_a,
            title="Noapte Alba - Autumn Push (finished)",
            hashtag="#liftlabdemoa",
            start=date(2026, 11, 1),
            duration_days=21,
            is_finished=True,
            targets=_TARGETS_A,
            planted_lift=PlantedLift(
                start_day=date(2026, 11, 1),
                relative_lift=0.06,
                end_day=date(2026, 11, 25),
                wave_steps=((date(2026, 11, 7), 0.12), (date(2026, 11, 15), 0.08)),
            ),
        ),
        CampaignRecord(
            id=stable_id("campaign-b"),
            song_id=song_b,
            title="Ultimul Tren - December Teaser (running)",
            hashtag="#liftlabdemob",
            start=date(2026, 11, 28),
            duration_days=28,
            is_finished=False,
            targets=_TARGETS_B,
            planted_lift=PlantedLift(
                start_day=date(2026, 11, 28),
                relative_lift=0.08,
                wave_steps=((date(2026, 12, 5), 0.12),),
            ),
        ),
    ]

    baselines = {song_a: 10_000.0, song_b: 7_500.0, **controls}
    lifts = {c.song_id: c.planted_lift for c in campaigns}
    control_sound_spikes = {
        weak_control_id: {date(2026, 11, 4): 5.0, date(2026, 11, 5): 6.0, date(2026, 11, 6): 4.5}
    }

    streams = SimulatedStreamSource(baselines, lifts, seed=SEED, chart_floor=RO_TOP200_FLOOR)
    usage = SimulatedSoundUsageSource(
        {song_a: 45.0, song_b: 32.0, **{k: 20.0 for k in controls}},
        lifts,
        seed=SEED,
        sound_spikes=control_sound_spikes,
    )
    stream_rows = {s.id: streams.fetch_daily_streams(s.id, DATA_START, DATA_END) for s in songs}
    usage_rows = {s.id: usage.fetch_daily_sound_usage(s.id, DATA_START, DATA_END) for s in songs}

    controls_by_campaign = _evaluate_controls(campaigns, list(controls), usage_rows)
    influencers, invites = _build_influencers(campaigns)
    videos, simulated_videos = _build_videos(campaigns, influencers)
    stats = SimulatedVideoStatsSource(simulated_videos, seed=SEED)
    snapshots = {
        v.tiktok_video_id: stats.fetch_snapshots(
            [v.tiktok_video_id],
            datetime.combine(v.posted_at.date(), datetime.min.time()),
            datetime.combine(_campaign(campaigns, v.campaign_id).analysis_end, datetime.max.time()),
        )
        for v in videos
    }
    daily_views_by_song = {
        c.song_id: daily_views_from_snapshots(
            [s for v in videos if v.campaign_id == c.id for s in snapshots[v.tiktok_video_id]]
        )
        for c in campaigns
    }
    video_city_source = SimulatedVideoCityViewsSource(
        daily_views_per_video([s for rows in snapshots.values() for s in rows]),
        audience_by_video=_AUDIENCE_BY_VIDEO,
        seed=SEED,
    )
    video_city_rows = {
        v.tiktok_video_id: video_city_source.fetch_video_city_views(
            [v.tiktok_video_id], DATA_START, _campaign(campaigns, v.campaign_id).analysis_end
        )
        for v in videos
    }
    city_views_by_song = {
        c.song_id: sum_city_views_by_day(
            r for v in videos if v.campaign_id == c.id for r in video_city_rows[v.tiktok_video_id]
        )
        for c in campaigns
    }
    city_source = SimulatedCityPanelSource(
        baselines, daily_views_by_song, seed=SEED, city_views_by_song=city_views_by_song
    )
    city_rows = {
        c.id: city_source.fetch_daily_city_panel(c.song_id, DATA_START, c.analysis_end)
        for c in campaigns
    }
    return DemoDataset(
        label_user_id=stable_id("label-user"),
        songs=songs,
        control_song_ids=list(controls),
        controls_by_campaign=controls_by_campaign,
        stream_rows=stream_rows,
        usage_rows=usage_rows,
        campaigns=campaigns,
        influencers=influencers,
        invites=invites,
        videos=videos,
        snapshots=snapshots,
        city_rows=city_rows,
        video_city_rows=video_city_rows,
    )


def _evaluate_controls(
    campaigns: list[CampaignRecord],
    control_ids: list[str],
    usage_rows: dict[str, list[DailySoundUsageRow]],
) -> dict[str, list[ControlSongRecord]]:
    evaluated: dict[str, list[ControlSongRecord]] = {}
    for campaign in campaigns:
        records: list[ControlSongRecord] = []
        for song_id in control_ids:
            weak = detect_weak_control(usage_rows[song_id], campaign.start, campaign.analysis_end)
            reason = (
                "Weak control: had its own TikTok sound spike during the campaign period (simulated)"
                if weak
                else "Similar Romanian chart baseline with steady social activity (simulated)"
            )
            records.append(ControlSongRecord(song_id=song_id, reason=reason, is_weak=weak))
        evaluated[campaign.id] = records
    return evaluated


def _campaign(campaigns: list[CampaignRecord], campaign_id: str) -> CampaignRecord:
    return next(c for c in campaigns if c.id == campaign_id)


def _build_influencers(campaigns: list[CampaignRecord]) -> tuple[list[InfluencerRecord], list[InviteRecord]]:
    people = [
        InfluencerRecord(stable_id("influencer-1"), "ana@example.test", "Ana (simulated)", "sim_open_id_1"),
        InfluencerRecord(stable_id("influencer-2"), "bogdan@example.test", "Bogdan (simulated)", "sim_open_id_2"),
        InfluencerRecord(stable_id("influencer-3"), "carla@example.test", None, None),  # invited, not joined
        InfluencerRecord(stable_id("influencer-4"), "daria@example.test", "Daria (simulated)", "sim_open_id_4"),
        InfluencerRecord(stable_id("influencer-5"), "emil@example.test", "Emil (simulated)", "sim_open_id_5"),
        InfluencerRecord(stable_id("influencer-6"), "florin@example.test", "Florin (simulated)", "sim_open_id_6"),
    ]
    invites: list[InviteRecord] = []
    for campaign in campaigns:
        invited_at = datetime.combine(campaign.start - timedelta(days=5), datetime.min.time())
        for person in people:
            joined = person.tiktok_open_id is not None
            invites.append(
                InviteRecord(
                    campaign_id=campaign.id,
                    influencer_id=person.id,
                    status="joined" if joined else "invited",
                    token=stable_id(f"invite-{campaign.id}-{person.id}"),
                    invited_at=invited_at,
                    joined_at=invited_at + timedelta(days=1) if joined else None,
                )
            )
    return people, invites


# (key, campaign index, influencer index, posted day, base daily views, {spike day: multiplier})
_VIDEO_PLAN = [
    ("v1", 0, 0, date(2026, 11, 2), 6_000.0, {date(2026, 11, 6): 8.0}),
    ("v2", 0, 1, date(2026, 11, 3), 5_000.0, {date(2026, 11, 6): 6.0, date(2026, 11, 7): 5.0}),
    ("v3", 0, 0, date(2026, 11, 10), 4_500.0, {date(2026, 11, 14): 7.0}),
    ("v4", 1, 0, date(2026, 11, 29), 2_600.0, {date(2026, 12, 4): 7.0}),
    ("v5", 1, 1, date(2026, 11, 30), 2_200.0, {date(2026, 12, 4): 6.0}),
    # Three more creators (MVP-17) without spikes, so the waves and the national verdicts stay as before.
    ("v6", 0, 3, date(2026, 11, 4), 2_400.0, {}),
    ("v7", 0, 4, date(2026, 11, 8), 2_600.0, {}),
    ("v8", 0, 5, date(2026, 11, 5), 2_400.0, {}),
    ("v9", 1, 3, date(2026, 12, 1), 550.0, {}),
    ("v10", 1, 4, date(2026, 12, 2), 500.0, {}),
    ("v11", 1, 5, date(2026, 12, 1), 550.0, {}),
]


# The planted attribution story (MVP-17): Ana's audience is strong in Cluj, Timisoara and Iasi, Bogdan's in
# Cluj and Constanta but barely in Timisoara. Timisoara converts and Constanta does not, so the
# cross-city attribution must credit Ana. Each other creator owns one telling city: Daria Milan (diaspora,
# converts), Emil Craiova (converts, small), Florin Madrid (does not). Multipliers scale each city's
# typical TikTok share.
_ANA_AUDIENCE = {
    "Cluj-Napoca": 1.7, "Timisoara": 2.6, "Iasi": 2.4, "Constanta": 0.4,
    "Madrid": 0.2, "Milan": 0.4, "London": 0.7, "Craiova": 0.4,
}
_BOGDAN_AUDIENCE = {
    "Cluj-Napoca": 1.7, "Timisoara": 0.12, "Iasi": 0.3, "Constanta": 2.4,
    "Madrid": 0.2, "Milan": 0.4, "London": 0.7, "Craiova": 0.4,
}
_DARIA_AUDIENCE = {"London": 6.0, "Milan": 8.0, "Madrid": 1.0, "Bucharest": 0.5}
_EMIL_AUDIENCE = {"Craiova": 12.0, "Bucharest": 1.0, "Cluj-Napoca": 0.3, "Timisoara": 0.3, "Iasi": 0.5}
_FLORIN_AUDIENCE = {"Madrid": 16.0, "Constanta": 1.0, "Cluj-Napoca": 0.3, "Timisoara": 0.3}
_AUDIENCE_BY_VIDEO = {
    "sim_video_v1": _ANA_AUDIENCE,
    "sim_video_v2": _BOGDAN_AUDIENCE,
    "sim_video_v3": _ANA_AUDIENCE,
    "sim_video_v4": _ANA_AUDIENCE,
    "sim_video_v5": _BOGDAN_AUDIENCE,
    "sim_video_v6": _DARIA_AUDIENCE,
    "sim_video_v7": _EMIL_AUDIENCE,
    "sim_video_v8": _FLORIN_AUDIENCE,
    "sim_video_v9": _DARIA_AUDIENCE,
    "sim_video_v10": _EMIL_AUDIENCE,
    "sim_video_v11": _FLORIN_AUDIENCE,
}


def _build_videos(
    campaigns: list[CampaignRecord], influencers: list[InfluencerRecord]
) -> tuple[list[VideoRecord], dict[str, SimulatedVideo]]:
    records: list[VideoRecord] = []
    simulated: dict[str, SimulatedVideo] = {}
    for key, campaign_index, influencer_index, posted, base, spikes in _VIDEO_PLAN:
        campaign, person = campaigns[campaign_index], influencers[influencer_index]
        tiktok_id = f"sim_video_{key}"
        records.append(
            VideoRecord(
                id=stable_id(f"video-{key}"),
                tiktok_video_id=tiktok_id,
                influencer_id=person.id,
                campaign_id=campaign.id,
                posted_at=datetime.combine(posted, datetime.min.time()),
                share_url=f"https://www.tiktok.com/@simulated/video/{tiktok_id}",
                description=f"Simulated clip {campaign.hashtag}",
            )
        )
        simulated[tiktok_id] = SimulatedVideo(posted, base, spikes)
    return records, simulated


def analyse_demo_campaign(
    dataset: DemoDataset, campaign: CampaignRecord, cutoff: date | None = None
) -> AnalysisResult:
    """Run the same pure analysis the database job runs, on in-memory rows up to `cutoff`."""
    end_day = cutoff or campaign.analysis_end

    def until_cutoff(rows: list[DailyStreamRow]) -> list[DailyStreamRow]:
        return [r for r in rows if r.day <= end_day]

    end_dt = datetime.combine(end_day, datetime.max.time())
    snapshots = [
        s
        for v in dataset.campaign_videos(campaign.id)
        for s in dataset.snapshots[v.tiktok_video_id]
        if s.captured_at <= end_dt
    ]
    controls = dataset.campaign_controls(campaign.id)
    city_panel = [r for r in dataset.city_rows.get(campaign.id, []) if r.day <= end_day]
    return analyse_campaign(
        until_cutoff(dataset.stream_rows[campaign.song_id]),
        [until_cutoff(dataset.stream_rows[c.song_id]) for c in controls],
        snapshots,
        campaign.start,
        weak_control_flags=[c.is_weak for c in controls],
        city_rows=city_panel,
        video_city_rows=[r for r in dataset.campaign_video_city_rows(campaign.id) if r.day <= end_day],
        influencer_by_video=dataset.influencer_by_video(campaign.id),
    )
