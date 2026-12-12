"""Simulated sources for the demo and the tests (MVP-14, MVP-16). Every row has source="simulated".

Deterministic: the noise of a given song and day depends only on (seed, song, day), so the same
question always gets the same answer, whatever range was asked for before.
"""
from __future__ import annotations

import math
import zlib
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Sequence

import numpy as np

from lift_lab.ports import (
    CityPanelSource,
    DailyCityInputRow,
    DailySoundUsageRow,
    DailyStreamRow,
    SoundUsageSource,
    StreamSource,
    VideoCityViewRow,
    VideoCityViewsSource,
    VideoSnapshotRow,
    VideoStatsSource,
)


@dataclass(frozen=True)
class PlantedLift:
    """A known lift the analysis must recover: +relative_lift from start_day, plus optional post-wave steps."""

    start_day: date
    relative_lift: float
    end_day: date | None = None
    wave_steps: tuple[tuple[date, float], ...] = ()

    def factor_on(self, day: date) -> float:
        if day < self.start_day:
            return 1.0
        if self.end_day is not None and day > self.end_day:
            return 1.0
        extra = self.relative_lift + sum(step for step_day, step in self.wave_steps if day >= step_day)
        return 1.0 + extra


def _noise(seed: int, key: str, day: date, scale: float) -> float:
    """Log-normal noise factor for one key and day."""
    rng = np.random.default_rng([seed, zlib.crc32(key.encode()), day.toordinal()])
    return math.exp(scale * rng.standard_normal())


def _weekly_factor(day: date, amplitude: float) -> float:
    # Mean over a full week is exactly 1, so seasonality does not shift the average level.
    return 1.0 + amplitude * math.sin(2 * math.pi * day.weekday() / 7)


def _days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def _simulated_rank(streams: int) -> int:
    """Approximate Romanian Top 200 rank from daily stream volume."""
    score = 200 - round(110 * math.log10(max(1.0, streams / 2_500.0)))
    return max(1, min(200, score))


class SimulatedStreamSource(StreamSource):
    def __init__(
        self,
        baselines: dict[str, float],
        planted_lifts: dict[str, PlantedLift] | None = None,
        noise: float = 0.05,
        weekly_amplitude: float = 0.10,
        seed: int = 0,
        chart_floor: int | None = None,
    ) -> None:
        self._baselines = baselines
        self._planted_lifts = planted_lifts or {}
        self._noise = noise
        self._weekly_amplitude = weekly_amplitude
        self._seed = seed
        self._chart_floor = chart_floor

    def fetch_daily_streams(self, song_key: str, start: date, end: date) -> list[DailyStreamRow]:
        if song_key not in self._baselines:
            raise KeyError(f"No simulated baseline for song {song_key!r}")
        rows: list[DailyStreamRow] = []
        for day in _days(start, end):
            row = self._row(song_key, day)
            if row is not None:
                rows.append(row)
        return rows

    def _row(self, song_key: str, day: date) -> DailyStreamRow | None:
        level = self._baselines[song_key] * _weekly_factor(day, self._weekly_amplitude)
        lift = self._planted_lifts.get(song_key)
        if lift is not None:
            level *= lift.factor_on(day)
        level *= _noise(self._seed, song_key, day, self._noise)
        streams = max(1, round(level))
        # DR-05: a day below the Top 200 floor yields no row (missing, never zero).
        if self._chart_floor is not None and streams < self._chart_floor:
            return None
        rank = _simulated_rank(streams) if self._chart_floor is not None else None
        return DailyStreamRow(song_key, day, streams, rank, "simulated")


class SimulatedSoundUsageSource(SoundUsageSource):
    """TikTok and Instagram sound creates follow the song's social activity and any planted spikes."""

    _PLATFORM_SHARE = {"tiktok": 1.0, "instagram": 0.25}

    def __init__(
        self,
        baseline_creates: dict[str, float],
        planted_lifts: dict[str, PlantedLift] | None = None,
        seed: int = 0,
        sound_spikes: dict[str, dict[date, float]] | None = None,
    ) -> None:
        self._baselines = baseline_creates
        self._planted_lifts = planted_lifts or {}
        self._seed = seed
        self._sound_spikes = sound_spikes or {}

    def fetch_daily_sound_usage(self, song_key: str, start: date, end: date) -> list[DailySoundUsageRow]:
        if song_key not in self._baselines:
            raise KeyError(f"No simulated sound usage for song {song_key!r}")
        return [
            self._row(song_key, day, platform)
            for day in _days(start, end)
            for platform in self._PLATFORM_SHARE
        ]

    def _row(self, song_key: str, day: date, platform: str) -> DailySoundUsageRow:
        level = self._baselines[song_key] * self._PLATFORM_SHARE[platform]
        lift = self._planted_lifts.get(song_key)
        if lift is not None and lift.factor_on(day) > 1.0:
            level *= 1.0 + 3.0 * (lift.factor_on(day) - 1.0)
        spike_multiplier = self._sound_spikes.get(song_key, {}).get(day, 1.0)
        level *= spike_multiplier
        creates = max(0, round(level * _noise(self._seed, f"{song_key}:{platform}", day, 0.15)))
        return DailySoundUsageRow(song_key, day, platform, creates, creates * 40, "simulated")  # type: ignore[arg-type]


@dataclass(frozen=True)
class SimulatedVideo:
    posted_on: date
    base_daily_views: float
    spikes: dict[date, float] = field(default_factory=dict)  # day -> multiplier of that day's normal growth


class SimulatedVideoStatsSource(VideoStatsSource):
    """One snapshot per day (at 12:00) with lifetime totals, like repeated video.list imports."""

    def __init__(self, videos: dict[str, SimulatedVideo], seed: int = 0) -> None:
        self._videos = videos
        self._seed = seed

    def fetch_snapshots(self, tiktok_video_ids: list[str], start: datetime, end: datetime) -> list[VideoSnapshotRow]:
        rows: list[VideoSnapshotRow] = []
        for video_id in tiktok_video_ids:
            if video_id not in self._videos:
                raise KeyError(f"No simulated video definition for {video_id!r}")
            rows.extend(self._snapshots_of(video_id, start, end))
        return rows

    def _snapshots_of(self, video_id: str, start: datetime, end: datetime) -> list[VideoSnapshotRow]:
        video = self._videos[video_id]
        rows: list[VideoSnapshotRow] = []
        lifetime_views = 0
        for day in _days(video.posted_on, end.date()):
            lifetime_views += self._growth(video_id, video, day)
            captured_at = datetime(day.year, day.month, day.day, 12)
            if start <= captured_at <= end:
                rows.append(self._snapshot(video_id, captured_at, lifetime_views))
        return rows

    def _growth(self, video_id: str, video: SimulatedVideo, day: date) -> int:
        age = (day - video.posted_on).days
        normal = video.base_daily_views * math.exp(-0.04 * age) * _noise(self._seed, video_id, day, 0.10)
        return round(normal * video.spikes.get(day, 1.0))

    @staticmethod
    def _snapshot(video_id: str, captured_at: datetime, views: int) -> VideoSnapshotRow:
        return VideoSnapshotRow(
            video_id,
            captured_at,
            views,
            round(views * 0.08),
            round(views * 0.004),
            round(views * 0.01),
            "simulated",
        )


@dataclass(frozen=True)
class CitySpec:
    """City profile for simulating daily Spotify for Artists city streams & TikTok audience location shares."""

    city: str
    country: str
    stream_share: float         # share of song's baseline streams
    base_tiktok_share: float    # typical daily share of TikTok audience views
    conversion_strength: float  # max relative daily stream lift from saturated local TikTok exposure (0 = non-converting)


DEFAULT_DEMO_CITIES: tuple[CitySpec, ...] = (
    CitySpec("Bucharest", "RO", 0.28, 0.26, 0.36),
    CitySpec("Cluj-Napoca", "RO", 0.13, 0.15, 0.46),
    CitySpec("Timisoara", "RO", 0.09, 0.09, 0.30),
    CitySpec("Iasi", "RO", 0.09, 0.10, 0.33),
    CitySpec("Brasov", "RO", 0.07, 0.07, 0.24),
    CitySpec("Constanta", "RO", 0.08, 0.10, 0.00),  # big TikTok share, zero Spotify conversion (empty views)
    CitySpec("Craiova", "RO", 0.06, 0.06, 0.20),
    CitySpec("London", "UK", 0.09, 0.08, 0.35),     # Romanian diaspora converter
    CitySpec("Milan", "IT", 0.06, 0.05, 0.27),      # Romanian diaspora converter
    CitySpec("Madrid", "ES", 0.05, 0.04, 0.00),     # diaspora non-converting control
)


def daily_views_per_video(snapshots: Iterable[VideoSnapshotRow]) -> dict[str, dict[date, int]]:
    """Convert cumulative snapshots into each video's daily incremental TikTok views."""
    by_video: dict[str, list[VideoSnapshotRow]] = defaultdict(list)
    for snap in snapshots:
        by_video[snap.tiktok_video_id].append(snap)
    per_video: dict[str, dict[date, int]] = {}
    for video_id, video_snapshots in by_video.items():
        daily: dict[date, int] = defaultdict(int)
        previous_views = 0
        for snap in sorted(video_snapshots, key=lambda s: s.captured_at):
            daily[snap.captured_at.date()] += max(0, snap.views - previous_views)
            previous_views = snap.views
        per_video[video_id] = dict(daily)
    return per_video


def daily_views_from_snapshots(snapshots: Iterable[VideoSnapshotRow]) -> dict[date, int]:
    """Convert cumulative video snapshots into total daily incremental TikTok views across a campaign."""
    daily_totals: dict[date, int] = defaultdict(int)
    for daily in daily_views_per_video(snapshots).values():
        for day, views in daily.items():
            daily_totals[day] += views
    return dict(daily_totals)


def sum_city_views_by_day(rows: Iterable[VideoCityViewRow]) -> dict[date, dict[str, int]]:
    """Sum every video's city views into one campaign total per city and day."""
    totals: dict[date, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for row in rows:
        totals[row.day][row.city] += row.views
    return {day: dict(cities) for day, cities in totals.items()}


class SimulatedVideoCityViewsSource(VideoCityViewsSource):
    """Splits each video's daily views across cities by that video's own audience profile (MVP-17).

    A profile multiplies each city's typical TikTok share, so two creators can reach different cities
    with the same song: the pattern the cross-city attribution has to recover.
    """

    def __init__(
        self,
        daily_views_by_video: dict[str, dict[date, int]],
        audience_by_video: dict[str, dict[str, float]] | None = None,
        cities: Sequence[CitySpec] = (),
        seed: int = 0,
    ) -> None:
        self._daily_views = daily_views_by_video
        self._audience = audience_by_video or {}
        self._cities = tuple(cities) or DEFAULT_DEMO_CITIES
        self._seed = seed

    def fetch_video_city_views(self, tiktok_video_ids: list[str], start: date, end: date) -> list[VideoCityViewRow]:
        rows: list[VideoCityViewRow] = []
        for video_id in tiktok_video_ids:
            if video_id not in self._daily_views:
                raise KeyError(f"No simulated daily views for video {video_id!r}")
            for day in _days(start, end):
                total = self._daily_views[video_id].get(day, 0)
                if total <= 0:
                    continue  # no views that day: no rows, never zero-filled
                for spec, views in zip(self._cities, self._split(video_id, day, total)):
                    rows.append(VideoCityViewRow(video_id, spec.city, spec.country, day, views, "simulated"))
        return rows

    def _split(self, video_id: str, day: date, total: int) -> list[int]:
        profile = self._audience.get(video_id, {})
        weights = [
            spec.base_tiktok_share
            * profile.get(spec.city, 1.0)
            * _noise(self._seed + 17, f"videocity:{video_id}:{spec.city}", day, 0.18)
            for spec in self._cities
        ]
        weight_sum = sum(weights)
        return [round(total * w / weight_sum) for w in weights]


from typing import Iterable


class SimulatedCityPanelSource(CityPanelSource):
    """Simulates daily Spotify for Artists city streams + daily TikTok location view shares (MVP-16).

    In converting cities, daily TikTok views drive a 1-to-2-day lagged nonlinear S-curve jump in local
    Spotify streams; in non-converting cities (conversion_strength=0), views do not move streams.
    """

    def __init__(
        self,
        song_baselines: dict[str, float],
        daily_tiktok_views_by_song: dict[str, dict[date, int]],
        cities: Sequence[CitySpec] = DEFAULT_DEMO_CITIES,
        noise: float = 0.045,
        weekly_amplitude: float = 0.10,
        seed: int = 0,
        city_views_by_song: dict[str, dict[date, dict[str, int]]] | None = None,
    ) -> None:
        self._baselines = song_baselines
        self._daily_views = daily_tiktok_views_by_song
        # When per-video city views exist, a city's views are the sum of its videos' views (MVP-17).
        self._city_views = city_views_by_song or {}
        self._cities = tuple(cities)
        self._noise = noise
        self._weekly_amplitude = weekly_amplitude
        self._seed = seed

    def fetch_daily_city_panel(self, song_key: str, start: date, end: date) -> list[DailyCityInputRow]:
        if song_key not in self._baselines:
            raise KeyError(f"No simulated city baseline for song {song_key!r}")
        # Include 3 warm-up days before `start` so day-0 lagged TikTok exposure is deterministic.
        all_days = _days(start - timedelta(days=3), end)
        song_views_by_day = self._daily_views.get(song_key, {})

        shares_by_day: dict[date, dict[str, float]] = {}
        city_views_by_day: dict[date, dict[str, int]] = {}
        song_city_views = self._city_views.get(song_key)
        for day in all_days:
            if song_city_views is not None:
                day_views = {spec.city: song_city_views.get(day, {}).get(spec.city, 0) for spec in self._cities}
                day_total = sum(day_views.values())
                shares_by_day[day] = {
                    city: (views / day_total if day_total else 0.0) for city, views in day_views.items()
                }
                city_views_by_day[day] = day_views
                continue
            total_views = song_views_by_day.get(day, 0)
            raw_weights = {
                spec.city: spec.base_tiktok_share * _noise(self._seed + 17, f"share:{song_key}:{spec.city}", day, 0.18)
                for spec in self._cities
            }
            weight_sum = sum(raw_weights.values())
            normalized = {city: w / weight_sum for city, w in raw_weights.items()}
            shares_by_day[day] = normalized
            city_views_by_day[day] = {city: round(total_views * share) for city, share in normalized.items()}

        rows: list[DailyCityInputRow] = []
        song_base = self._baselines[song_key]
        for day in _days(start, end):
            week_mult = _weekly_factor(day, self._weekly_amplitude)
            for spec in self._cities:
                city_base = max(50.0, song_base * spec.stream_share)
                v_t = city_views_by_day[day][spec.city]
                v_1 = city_views_by_day[day - timedelta(days=1)][spec.city]
                v_2 = city_views_by_day[day - timedelta(days=2)][spec.city]
                lagged_views = 0.25 * v_t + 0.45 * v_1 + 0.30 * v_2

                intensity = lagged_views / city_base
                # Hill S-curve: trickle views have tiny impact; crossing the viral threshold converts strongly.
                half_sat = 0.65
                hill = (intensity / half_sat) ** 2 / (1.0 + (intensity / half_sat) ** 2)
                causal_mult = 1.0 + spec.conversion_strength * hill

                streams_level = (
                    city_base
                    * week_mult
                    * causal_mult
                    * _noise(self._seed + 31, f"citystream:{song_key}:{spec.city}", day, self._noise)
                )
                rows.append(
                    DailyCityInputRow(
                        song_key=song_key,
                        city=spec.city,
                        country=spec.country,
                        day=day,
                        spotify_streams=max(1, round(streams_level)),
                        tiktok_views_share=round(shares_by_day[day][spec.city], 4),
                        tiktok_views=v_t,
                        source="simulated",
                    )
                )
        return rows
