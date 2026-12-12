"""Builds the whole simulated demo world in memory, through the ports (MVP-14).

This is a job module: it is where the simulated adapters are chosen. Fixed seed, fixed dates, no clock.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from lift_lab.adapters.simulated import (
    PlantedLift,
    SimulatedSoundUsageSource,
    SimulatedStreamSource,
    SimulatedVideo,
    SimulatedVideoStatsSource,
)
from lift_lab.jobs.run_analysis import AnalysisResult, analyse_campaign
from lift_lab.ports import DailySoundUsageRow, DailyStreamRow, VideoSnapshotRow

SEED = 42
DATA_START = date(2026, 9, 21)
DATA_END = date(2026, 11, 19)  # 60 days; "today" of the demo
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
    stream_rows: dict[str, list[DailyStreamRow]]
    usage_rows: dict[str, list[DailySoundUsageRow]]
    campaigns: list[CampaignRecord]
    influencers: list[InfluencerRecord]
    invites: list[InviteRecord]
    videos: list[VideoRecord]
    snapshots: dict[str, list[VideoSnapshotRow]]  # by tiktok_video_id

    def song(self, song_id: str) -> SongRecord:
        return next(s for s in self.songs if s.id == song_id)

    def campaign_videos(self, campaign_id: str) -> list[VideoRecord]:
        return [v for v in self.videos if v.campaign_id == campaign_id]


_TARGETS = (("influencers_joined", 3.0), ("campaign_views", 500_000.0),
            ("sound_creates", 2_000.0), ("extra_streams", 50_000.0))
_CONTROL_BASELINES = {"control-1": 8_000.0, "control-2": 12_000.0, "control-3": 5_000.0, "control-4": 9_500.0}


def build_demo_dataset() -> DemoDataset:
    song_a, song_b = stable_id("song-campaign-a"), stable_id("song-campaign-b")
    controls = {stable_id(name): base for name, base in _CONTROL_BASELINES.items()}
    songs = [SongRecord(song_a, "Demo Song A (simulated)", "Demo Artist"),
             SongRecord(song_b, "Demo Song B (simulated)", "Demo Artist")]
    songs += [SongRecord(stable_id(n), f"Control Song {i} (simulated)", "Various")
              for i, n in enumerate(_CONTROL_BASELINES, 1)]
    campaigns = [
        CampaignRecord(stable_id("campaign-a"), song_a, "Demo campaign A (finished)", "#liftlabdemoa",
                       date(2026, 10, 21), 21, True, _TARGETS, PlantedLift(date(2026, 10, 21), 0.20)),
        CampaignRecord(stable_id("campaign-b"), song_b, "Demo campaign B (running)", "#liftlabdemob",
                       date(2026, 11, 5), 30, False, _TARGETS, PlantedLift(date(2026, 11, 5), 0.10)),
    ]
    baselines = {song_a: 10_000.0, song_b: 7_000.0, **controls}
    lifts = {c.song_id: c.planted_lift for c in campaigns}
    streams = SimulatedStreamSource(baselines, lifts, seed=SEED)
    usage = SimulatedSoundUsageSource({song_a: 40.0, song_b: 30.0, **{k: 20.0 for k in controls}}, lifts, seed=SEED)
    stream_rows = {s.id: streams.fetch_daily_streams(s.id, DATA_START, DATA_END) for s in songs}
    usage_rows = {s.id: usage.fetch_daily_sound_usage(s.id, DATA_START, DATA_END) for s in songs}

    influencers, invites = _build_influencers(campaigns)
    videos, simulated_videos = _build_videos(campaigns, influencers)
    stats = SimulatedVideoStatsSource(simulated_videos, seed=SEED)
    snapshots = {
        v.tiktok_video_id: stats.fetch_snapshots(
            [v.tiktok_video_id], datetime.combine(v.posted_at.date(), datetime.min.time()),
            datetime.combine(_campaign(campaigns, v.campaign_id).analysis_end, datetime.max.time()))
        for v in videos
    }
    return DemoDataset(stable_id("label-user"), songs, list(controls), stream_rows, usage_rows,
                       campaigns, influencers, invites, videos, snapshots)


def _campaign(campaigns: list[CampaignRecord], campaign_id: str) -> CampaignRecord:
    return next(c for c in campaigns if c.id == campaign_id)


def _build_influencers(campaigns: list[CampaignRecord]) -> tuple[list[InfluencerRecord], list[InviteRecord]]:
    people = [
        InfluencerRecord(stable_id("influencer-1"), "ana@example.test", "Ana (simulated)", "sim_open_id_1"),
        InfluencerRecord(stable_id("influencer-2"), "bogdan@example.test", "Bogdan (simulated)", "sim_open_id_2"),
        InfluencerRecord(stable_id("influencer-3"), "carla@example.test", None, None),  # invited, not joined
    ]
    invites = []
    for campaign in campaigns:
        invited_at = datetime.combine(campaign.start - timedelta(days=5), datetime.min.time())
        for person in people:
            joined = person.tiktok_open_id is not None
            invites.append(InviteRecord(
                campaign.id, person.id, "joined" if joined else "invited",
                stable_id(f"invite-{campaign.id}-{person.id}"), invited_at,
                invited_at + timedelta(days=1) if joined else None))
    return people, invites


# (key, campaign index, influencer index, posted day, base daily views, {spike day: multiplier})
_VIDEO_PLAN = [
    ("v1", 0, 0, date(2026, 10, 22), 6_000.0, {date(2026, 10, 27): 8.0}),
    ("v2", 0, 1, date(2026, 10, 23), 5_000.0, {date(2026, 10, 27): 6.0, date(2026, 10, 28): 5.0}),
    ("v3", 0, 0, date(2026, 11, 1), 4_000.0, {date(2026, 11, 5): 7.0}),
    ("v4", 1, 0, date(2026, 11, 6), 3_000.0, {date(2026, 11, 10): 7.0}),
    ("v5", 1, 1, date(2026, 11, 7), 2_500.0, {date(2026, 11, 10): 6.0}),
]


def _build_videos(campaigns, influencers) -> tuple[list[VideoRecord], dict[str, SimulatedVideo]]:
    records, simulated = [], {}
    for key, campaign_index, influencer_index, posted, base, spikes in _VIDEO_PLAN:
        campaign, person = campaigns[campaign_index], influencers[influencer_index]
        tiktok_id = f"sim_video_{key}"
        records.append(VideoRecord(
            stable_id(f"video-{key}"), tiktok_id, person.id, campaign.id,
            datetime.combine(posted, datetime.min.time()), f"https://www.tiktok.com/@simulated/video/{tiktok_id}",
            f"Simulated clip {campaign.hashtag}"))
        simulated[tiktok_id] = SimulatedVideo(posted, base, spikes)
    return records, simulated


def analyse_demo_campaign(dataset: DemoDataset, campaign: CampaignRecord) -> AnalysisResult:
    """Run the same pure analysis the database job runs, on in-memory rows."""
    def until_end(rows: list[DailyStreamRow]) -> list[DailyStreamRow]:
        return [r for r in rows if r.day <= campaign.analysis_end]

    snapshots = [s for v in dataset.campaign_videos(campaign.id) for s in dataset.snapshots[v.tiktok_video_id]]
    return analyse_campaign(
        until_end(dataset.stream_rows[campaign.song_id]),
        [until_end(dataset.stream_rows[cid]) for cid in dataset.control_song_ids],
        snapshots, campaign.start)
