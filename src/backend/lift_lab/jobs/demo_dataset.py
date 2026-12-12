"""Builds the whole simulated demo world in memory, through the ports (MVP-14).

This is a job module: it is where the simulated adapters are chosen. Fixed seed, fixed dates, no clock.
Dates are anchored so DATA_END matches the Hackstage demo window (12-13 Dec 2026):
- Campaign A is finished (1 Nov - 22 Nov 2026) -> scale verdict (big reach, clear conversion).
- Campaign B is running live (~50% elapsed on 12 Dec 2026) -> boost verdict (small reach so far, converting).
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta

from lift_lab.adapters.simulated import (
    CitySpec,
    PlantedLift,
    SimulatedCityPanelSource,
    SimulatedSoundUsageSource,
    SimulatedStreamSource,
    SimulatedVideo,
    SimulatedVideoStatsSource,
    daily_views_from_snapshots,
)
from lift_lab.analysis.lift import detect_weak_control
from lift_lab.jobs.run_analysis import AnalysisResult, analyse_campaign
from lift_lab.ports import DailyCityInputRow, DailySoundUsageRow, DailyStreamRow, VideoSnapshotRow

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
        return self.end - timedelta(days=1) if self.is_finished else DATA_END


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
    song_c, song_d = stable_id("song-campaign-c"), stable_id("song-campaign-d")
    controls = {stable_id(name): base for name, base in _CONTROL_BASELINES.items()}
    weak_control_id = stable_id("control-4")

    songs = [
        SongRecord(song_a, "Noapte Alba (simulated)", "Demo Artist RO"),
        SongRecord(song_b, "Ultimul Tren (simulated)", "Demo Artist RO"),
        SongRecord(song_c, "Ecou (simulated)", "Demo Artist RO"),
        SongRecord(song_d, "Fara Semnal (simulated)", "Demo Artist RO"),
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

    for suffix, song_id, title in [
        ("c", song_c, "Ecou - Viral hook"),
        ("d", song_d, "Fara Semnal - Pilot"),
    ]:
        campaigns.append(CampaignRecord(
            id=stable_id(f"campaign-{suffix}"), song_id=song_id,
            title=f"{title} (finished)", hashtag=f"#liftlabdemo{suffix}",
            start=date(2026, 11, 12), duration_days=21, is_finished=True, targets=_TARGETS_A,
            planted_lift=PlantedLift(start_day=date(2026, 11, 12), relative_lift=0.0),
        ))
    campaigns = [replace(c, title=f"[SIMULATED] {c.title}") for c in campaigns]
    baselines = {song_a: 10_000.0, song_b: 7_500.0, song_c: 9_000.0, song_d: 8_500.0, **controls}
    lifts = {c.song_id: c.planted_lift for c in campaigns}
    control_sound_spikes = {
        weak_control_id: {date(2026, 11, 4): 5.0, date(2026, 11, 5): 6.0, date(2026, 11, 6): 4.5}
    }

    streams = SimulatedStreamSource(baselines, lifts, seed=SEED, chart_floor=RO_TOP200_FLOOR)
    usage = SimulatedSoundUsageSource(
        {song_a: 45.0, song_b: 32.0, song_c: 95.0, song_d: 12.0, **{k: 20.0 for k in controls}},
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
    # One simulated series per country. Never overwrite several cities sharing a country key.
    markets = (
        CitySpec("Romania", "RO", 0.80, 0.73, 0.34),
        CitySpec("United Kingdom", "GB", 0.09, 0.12, 0.35),
        CitySpec("Italy", "IT", 0.06, 0.09, 0.27),
        CitySpec("Spain", "ES", 0.05, 0.06, 0.00),
    )
    city_rows = {}
    for c in campaigns:
        panel = markets if c.song_id in (song_a, song_b) else tuple(replace(m, conversion_strength=0) for m in markets)
        source = SimulatedCityPanelSource(baselines, daily_views_by_song, cities=panel, seed=SEED)
        city_rows[c.id] = source.fetch_daily_city_panel(c.song_id, DATA_START, c.analysis_end)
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
    ("v6", 2, 0, date(2026, 11, 13), 14_000.0, {date(2026, 11, 19): 12.0}),
    ("v7", 2, 1, date(2026, 11, 14), 9_500.0, {date(2026, 11, 19): 8.0}),
    ("v8", 3, 0, date(2026, 11, 13), 800.0, {date(2026, 11, 19): 4.0}),
    ("v5", 1, 1, date(2026, 11, 30), 2_200.0, {date(2026, 12, 4): 6.0}),
]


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
    )
