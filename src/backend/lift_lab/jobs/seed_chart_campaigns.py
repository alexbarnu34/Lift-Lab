"""Entry point: demo campaigns on REAL catalog songs, with SIMULATED TikTok posts (MVP-14 variant).

The streams are the real Romanian Spotify chart rows already in the catalog (source kworb); only the
influencers, their posts and the posts' view counts are simulated, through the VideoStatsSource port.
Each campaign starts on the day its song really rose (or stayed flat) in the chart, picked by running
the app's own measurement on the stored chart history, so the verdict the dashboard computes is the
one the real chart supports. The four cover the four situations: scale, boost, stop or change, cut.

    python -m lift_lab.jobs.seed_chart_campaigns --dry-run  # prints the plan, no database
    python -m lift_lab.jobs.seed_chart_campaigns            # replaces this job's own campaigns only

HACKATHON SHORTCUT: the start days come from where the chart rose, not from a known real campaign;
replace them with real campaign dates once a label shares its history.
"""
from __future__ import annotations

import argparse
import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from lift_lab.adapters.simulated import (
    CitySpec,
    SimulatedSoundUsageSource,
    SimulatedVideo,
    SimulatedVideoCityViewsSource,
    SimulatedCityPanelSource,
    SimulatedVideoStatsSource,
    daily_views_per_video,
)
from lift_lab.config import DEFAULT_DEMO_LABEL, read_demo_email, read_demo_password_hash
from lift_lab.db.reader import DatabaseReader
from lift_lab.db.writer import DatabaseWriter, connect
from lift_lab.jobs.demo_dataset import stable_id
from lift_lab.ports import DailyCityInputRow, DailySoundUsageRow, VideoCityViewRow, VideoSnapshotRow

SEED = 20261212
# Morning posts: the daily import (12:00) already sees the posting day's first views.
POSTED_AT = time(9, 0)
# A TikTok post's daily views relative to its first day: most come in the first two or three days,
# then a long tail. Without this curve every day looks the same and no spike lines up with the chart.
LAUNCH_CURVE: tuple[float, ...] = (1.0, 0.75, 0.4, 0.22, 0.14, 0.1, 0.08)
# Campaigns this job wrote before (other songs); removed on every run so they never linger on screen.
RETIRED_KEYS: tuple[str, ...] = ("irina_rimes_snu", "alina_eremia_genul")


# The 11 markets as places for the per-video audience split (city = the country's name). The base shares
# are a Romanian song's typical TikTok audience: mostly Romania, then the largest diaspora countries.
COUNTRY_AUDIENCE: tuple[CitySpec, ...] = tuple(
    CitySpec(name, code, 0.0, share, 0.0)
    for name, code, share in (
        ("Romania", "RO", 0.62), ("Italy", "IT", 0.08), ("Germany", "DE", 0.07), ("Spain", "ES", 0.06),
        ("United Kingdom", "GB", 0.05), ("Austria", "AT", 0.03), ("France", "FR", 0.03),
        ("United States", "US", 0.02), ("Netherlands", "NL", 0.015), ("Belgium", "BE", 0.015), ("Ireland", "IE", 0.01),
    )
)
# How a creator's followers differ from that typical audience (multipliers per country).
AUDIENCES: dict[str, dict[str, float]] = {
    "ro": {"Romania": 1.3},
    "diaspora_west": {"Romania": 0.5, "Germany": 4.0, "Austria": 4.0, "Netherlands": 3.0, "Belgium": 3.0},
    "diaspora_south": {"Romania": 0.5, "Italy": 4.0, "Spain": 4.0},
    "uk": {"Romania": 0.5, "United Kingdom": 5.0, "Ireland": 5.0},
}


# A Romanian song's Spotify streams abroad relative to Romania (diaspora size); each campaign's own
# profile varies these, so no two songs share a country pattern.
TYPICAL_STREAM_SHARE: dict[str, float] = {
    "Italy": 0.11, "Germany": 0.09, "Spain": 0.08, "United Kingdom": 0.06, "Austria": 0.035, "France": 0.03,
    "United States": 0.02, "Netherlands": 0.02, "Belgium": 0.02, "Ireland": 0.012,
}


@dataclass(frozen=True)
class Creator:
    handle: str
    posts_on_day: int        # 0 = the campaign's first day
    daily_views: float       # views on the posting day; later days follow LAUNCH_CURVE
    joined: bool = True
    audience: str = "ro"     # key of AUDIENCES


@dataclass(frozen=True)
class ChartCampaignSpec:
    key: str
    artist: str
    song_title: str
    title: str
    start: date
    duration_days: int
    creators: tuple[Creator, ...]
    views_goal: int
    extra_streams_goal: int
    sound_creates_per_day: float
    ro_daily_streams: float          # the song's usual Romanian Spotify streams a day (real chart level, rounded)
    converts_abroad: bool            # whether the diaspora countries turn views into streams in this scenario

    @property
    def hashtag(self) -> str:
        return f"#liftlab_{self.key}"

    @property
    def campaign_id(self) -> str:
        return stable_id(f"chart-campaign:{self.key}")

    @property
    def end(self) -> date:
        return self.start + timedelta(days=self.duration_days)


# Start days: where the song's real RO chart line rose most against matched controls (scale, boost), or
# rose about as much as similar songs did (stop or change, cut), found with lib/ml/measurement.ts on the
# stored history. Posts land on the days the chart line steps up, so the TikTok spikes and the stream
# spikes line up where the campaign worked. Views are sized to land on either side of the 100,000
# high-reach line, so the real lift plus the simulated reach gives each of the four situations.
SPECS: tuple[ChartCampaignSpec, ...] = (
    ChartCampaignSpec(
        "jador_tpa", "Jador", "Tu Piele Alba, Eu Maro", "Tu Piele Alba, Eu Maro – December push",
        date(2026, 12, 1), 7,
        (Creator("vlad.edits", 0, 26_000, audience="diaspora_west"), Creator("dansam.ro", 0, 18_000),
         Creator("ioana.moves", 2, 48_000), Creator("mara.daily", 3, 22_000, audience="diaspora_south"),
         Creator("andrei.pov", 0, 0, joined=False)),
        views_goal=250_000, extra_streams_goal=20_000, sound_creates_per_day=90,
        ro_daily_streams=13_000, converts_abroad=True,
    ),
    ChartCampaignSpec(
        "aerozen_sexyz", "Aerozen", "sexyZ", "sexyZ – creator seeding",
        date(2026, 11, 25), 7,
        (Creator("radu.trends", 0, 14_000), Creator("bianca.gym", 2, 9_000, audience="uk"), Creator("tavi.cars", 6, 6_000)),
        views_goal=60_000, extra_streams_goal=12_000, sound_creates_per_day=25,
        ro_daily_streams=8_000, converts_abroad=True,
    ),
    ChartCampaignSpec(
        "lele_bolnavi", "Lele", "Bolnavi amândoi", "Bolnavi amândoi – viral hook",
        date(2026, 11, 23), 7,
        (Creator("ela.lipsync", 0, 38_000, audience="diaspora_south"), Creator("cosmin.story", 0, 30_000),
         Creator("diana.vlogs", 0, 16_000, audience="uk"), Creator("nico.duet", 1, 14_000)),
        views_goal=300_000, extra_streams_goal=10_000, sound_creates_per_day=120,
        ro_daily_streams=15_500, converts_abroad=False,
    ),
    ChartCampaignSpec(
        "iuly_neamtu_mercedes", "Iuly Neamtu", "Mercedes", "Mercedes – pilot",
        date(2026, 11, 28), 7,
        (Creator("sara.outfit", 0, 7_000), Creator("matei.short", 1, 4_500, audience="diaspora_west")),
        views_goal=50_000, extra_streams_goal=5_000, sound_creates_per_day=8,
        ro_daily_streams=8_500, converts_abroad=False,
    ),
)

TARGET_METRICS = ("influencers_joined", "campaign_views", "sound_creates", "extra_streams")


@dataclass(frozen=True)
class PlannedPost:
    tiktok_video_id: str
    handle: str
    posted_at: datetime
    snapshots: list[VideoSnapshotRow]

    country_views: list[VideoCityViewRow]

    @property
    def views(self) -> int:
        return self.snapshots[-1].views if self.snapshots else 0


def simulated_creator_email(handle: str) -> str:
    # The reserved .example domain marks these creators as made up; the screen shows no "simulated" word.
    return f"{handle}@creators.example"


def launched_video(posted_on: date, first_day_views: float) -> SimulatedVideo:
    """A post whose daily views follow LAUNCH_CURVE (the simulator's own slow decay stays underneath)."""
    curve = {posted_on + timedelta(days=age): factor for age, factor in enumerate(LAUNCH_CURVE)}
    tail = LAUNCH_CURVE[-1]
    return SimulatedVideo(posted_on, first_day_views, _with_tail(curve, posted_on + timedelta(days=len(LAUNCH_CURVE)), tail))


def _with_tail(curve: dict[date, float], from_day: date, factor: float, days: int = 30) -> dict[date, float]:
    return {**curve, **{from_day + timedelta(days=n): factor for n in range(days)}}


def plan_posts(spec: ChartCampaignSpec) -> list[PlannedPost]:
    """One post per joined creator, its daily view totals simulated up to the campaign's last day."""
    posters = [c for c in spec.creators if c.joined]
    videos = {
        f"simulated_{spec.key}_{c.handle}": launched_video(spec.start + timedelta(days=c.posts_on_day), c.daily_views)
        for c in posters
    }
    source = SimulatedVideoStatsSource(videos, seed=SEED)
    last_capture = datetime.combine(spec.end - timedelta(days=1), time(23, 59))
    snapshots = {
        video_id: source.fetch_snapshots([video_id], datetime.combine(video.posted_on, POSTED_AT), last_capture)
        for video_id, video in videos.items()
    }
    # Each post's daily views split across the 11 markets by its creator's audience (VideoCityViewsSource port).
    audience = SimulatedVideoCityViewsSource(
        daily_views_per_video(row for rows in snapshots.values() for row in rows),
        audience_by_video={f"simulated_{spec.key}_{c.handle}": AUDIENCES[c.audience] for c in posters},
        cities=COUNTRY_AUDIENCE,
        seed=SEED,
    )
    return [
        PlannedPost(
            video_id, creator.handle, datetime.combine(video.posted_on, POSTED_AT), snapshots[video_id],
            audience.fetch_video_city_views([video_id], video.posted_on, spec.end - timedelta(days=1)),
        )
        for creator, (video_id, video) in zip(posters, videos.items())
    ]


def plan_sound_usage(spec: ChartCampaignSpec) -> list[DailySoundUsageRow]:
    """Daily TikTok/Instagram creates of the song's sound from two weeks before to the campaign's end.

    Posting days lift the creates: people reuse a sound once creators push it."""
    posting_days = {spec.start + timedelta(days=c.posts_on_day) for c in spec.creators if c.joined}
    source = SimulatedSoundUsageSource(
        {spec.key: spec.sound_creates_per_day},
        seed=SEED,
        sound_spikes={spec.key: {day: 2.5 for day in posting_days}},
    )
    return source.fetch_daily_sound_usage(spec.key, spec.start - timedelta(days=14), spec.end - timedelta(days=1))


def country_profile(spec: ChartCampaignSpec) -> tuple[CitySpec, ...]:
    """The 10 countries abroad for this campaign: own stream level and own conversion, seeded per campaign.

    Where the campaign converts, most countries turn views into streams but a few stay empty views;
    where it does not, every country moves at most a little. Romania is left out: its chart rows are real."""
    rng = random.Random(f"{SEED}:{spec.key}")
    profile = []
    for spec_country in COUNTRY_AUDIENCE:
        if spec_country.country == "RO":
            continue
        share = TYPICAL_STREAM_SHARE[spec_country.city] * rng.uniform(0.55, 1.6)
        if spec.converts_abroad:
            strength = 0.0 if rng.random() < 0.3 else rng.uniform(0.12, 0.5)
        else:
            strength = rng.uniform(0.0, 0.04)
        profile.append(CitySpec(spec_country.city, spec_country.country, share, spec_country.base_tiktok_share, strength))
    return tuple(profile)


def plan_country_panel(spec: ChartCampaignSpec, posts: list[PlannedPost]) -> list[DailyCityInputRow]:
    """Daily Spotify streams abroad from two weeks before to the campaign's last day (SIMULATED panel).

    Each country's streams follow its own level, weekly rhythm and noise; in a converting country the
    campaign's views there lift streams one to two days later (the simulator's S-curve)."""
    countries = country_profile(spec)
    views: dict[date, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for post in posts:
        for row in post.country_views:
            views[row.day][row.city] += row.views
    source = SimulatedCityPanelSource(
        {spec.key: spec.ro_daily_streams},
        {},
        cities=countries,
        noise=0.06,
        weekly_amplitude=0.08,
        seed=SEED,
        city_views_by_song={spec.key: {day: dict(by_city) for day, by_city in views.items()}},
    )
    return source.fetch_daily_city_panel(spec.key, spec.start - timedelta(days=14), spec.end - timedelta(days=1))


def describe(spec: ChartCampaignSpec, posts: list[PlannedPost]) -> str:
    total = sum(p.views for p in posts)
    return (
        f"- {spec.artist} – {spec.song_title}: {spec.start} for {spec.duration_days} days, {spec.hashtag}, "
        f"{len(posts)} simulated posts, {total:,} simulated views ({'high' if total >= 100_000 else 'modest'} reach)"
    )


def write_campaign(writer: DatabaseWriter, owner_id: str, song_id: str, spec: ChartCampaignSpec, posts: list[PlannedPost]) -> None:
    # Not is_seeded: the app's cloud analysis measures these on the real chart rows, like a label's own campaign.
    writer.insert_campaign(owner_id, song_id, spec.title, spec.hashtag, spec.start, spec.duration_days, False, id=spec.campaign_id)
    goals = {
        "influencers_joined": sum(1 for c in spec.creators if c.joined) + 1,
        "campaign_views": spec.views_goal,
        "sound_creates": 300,
        "extra_streams": spec.extra_streams_goal,
    }
    for metric in TARGET_METRICS:
        writer.insert_target(spec.campaign_id, metric, goals[metric])

    invited_at = datetime.combine(spec.start - timedelta(days=4), time(10, 0))
    influencer_ids: dict[str, str] = {}
    for creator in spec.creators:
        influencer_id = writer.upsert_influencer(simulated_creator_email(creator.handle), f"@{creator.handle}")
        influencer_ids[creator.handle] = influencer_id
        writer.insert_campaign_influencer(
            spec.campaign_id, influencer_id, "joined" if creator.joined else "invited",
            stable_id(f"chart-invite:{spec.key}:{creator.handle}"), invited_at,
            invited_at + timedelta(days=1) if creator.joined else None,
        )
    tag_page = f"https://www.tiktok.com/tag/{spec.hashtag.lstrip('#')}"
    for post in posts:
        video_id = writer.insert_video(
            post.tiktok_video_id, influencer_ids[post.handle], spec.campaign_id, post.posted_at, tag_page,
            f"{spec.hashtag} {spec.song_title}", "hashtag", "simulated",
        )
        writer.insert_snapshots(video_id, post.snapshots)
        writer.insert_video_city_views(video_id, post.country_views)
    writer.insert_sound_usage(song_id, plan_sound_usage(spec))
    writer.insert_simulated_country_days(spec.campaign_id, plan_country_panel(spec, posts))


def main() -> None:
    parser = argparse.ArgumentParser(description="Demo campaigns on real chart songs with simulated TikTok posts")
    parser.add_argument("--dry-run", action="store_true", help="print the plan, no database")
    args = parser.parse_args()

    plans = [(spec, plan_posts(spec)) for spec in SPECS]
    print("\n".join(describe(spec, posts) for spec, posts in plans))
    if args.dry_run:
        print("Dry run: nothing written.")
        return
    with connect() as connection:  # commits on success, rolls back on error
        reader, writer = DatabaseReader(connection), DatabaseWriter(connection)
        song_ids = {spec.key: reader.find_song_id(spec.artist, spec.song_title) for spec in SPECS}
        writer.clear_chart_demo_campaigns(
            [s.campaign_id for s in SPECS] + [stable_id(f"chart-campaign:{k}") for k in RETIRED_KEYS],
            [s.hashtag for s in SPECS] + [f"#liftlab_{k}" for k in RETIRED_KEYS],
        )
        writer.clear_unlinked_demo_creators("@creators.example")
        owner_id = writer.upsert_label_user(read_demo_email(), read_demo_password_hash(), DEFAULT_DEMO_LABEL)
        for spec, posts in plans:
            write_campaign(writer, owner_id, song_ids[spec.key], spec, posts)
    print("Wrote the chart demo campaigns. The dashboard computes their lift and verdict on first open.")


if __name__ == "__main__":
    main()
