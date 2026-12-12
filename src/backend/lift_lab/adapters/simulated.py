"""Simulated sources for the demo and the tests (MVP-14). Every row has source="simulated".

Deterministic: the noise of a given song and day depends only on (seed, song, day), so the same
question always gets the same answer, whatever range was asked for before.
"""
from __future__ import annotations

import math
import zlib
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

import numpy as np

from lift_lab.ports import (
    DailySoundUsageRow,
    DailyStreamRow,
    SoundUsageSource,
    StreamSource,
    VideoSnapshotRow,
    VideoStatsSource,
)


@dataclass(frozen=True)
class PlantedLift:
    """A known lift the analysis must be able to recover: +relative_lift on every day from start_day."""
    start_day: date
    relative_lift: float


def _noise(seed: int, key: str, day: date, scale: float) -> float:
    """Log-normal noise factor for one key and day."""
    rng = np.random.default_rng([seed, zlib.crc32(key.encode()), day.toordinal()])
    return math.exp(scale * rng.standard_normal())


def _weekly_factor(day: date, amplitude: float) -> float:
    # Mean over a full week is exactly 1, so seasonality does not shift the average level.
    return 1.0 + amplitude * math.sin(2 * math.pi * day.weekday() / 7)


def _days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


class SimulatedStreamSource(StreamSource):
    def __init__(
        self,
        baselines: dict[str, float],
        planted_lifts: dict[str, PlantedLift] | None = None,
        noise: float = 0.05,
        weekly_amplitude: float = 0.10,
        seed: int = 0,
    ) -> None:
        self._baselines = baselines
        self._planted_lifts = planted_lifts or {}
        self._noise = noise
        self._weekly_amplitude = weekly_amplitude
        self._seed = seed

    def fetch_daily_streams(self, song_key: str, start: date, end: date) -> list[DailyStreamRow]:
        if song_key not in self._baselines:
            raise KeyError(f"No simulated baseline for song {song_key!r}")
        return [self._row(song_key, day) for day in _days(start, end)]

    def _row(self, song_key: str, day: date) -> DailyStreamRow:
        level = self._baselines[song_key] * _weekly_factor(day, self._weekly_amplitude)
        lift = self._planted_lifts.get(song_key)
        if lift is not None and day >= lift.start_day:
            level *= 1.0 + lift.relative_lift
        level *= _noise(self._seed, song_key, day, self._noise)
        return DailyStreamRow(song_key, day, max(1, round(level)), None, "simulated")


class SimulatedSoundUsageSource(SoundUsageSource):
    """TikTok sound creates follow the same planted lift (a campaign makes the sound spread too)."""

    _PLATFORM_SHARE = {"tiktok": 1.0, "instagram": 0.25}

    def __init__(
        self,
        baseline_creates: dict[str, float],
        planted_lifts: dict[str, PlantedLift] | None = None,
        seed: int = 0,
    ) -> None:
        self._baselines = baseline_creates
        self._planted_lifts = planted_lifts or {}
        self._seed = seed

    def fetch_daily_sound_usage(self, song_key: str, start: date, end: date) -> list[DailySoundUsageRow]:
        if song_key not in self._baselines:
            raise KeyError(f"No simulated sound usage for song {song_key!r}")
        return [self._row(song_key, day, platform) for day in _days(start, end) for platform in self._PLATFORM_SHARE]

    def _row(self, song_key: str, day: date, platform: str) -> DailySoundUsageRow:
        level = self._baselines[song_key] * self._PLATFORM_SHARE[platform]
        lift = self._planted_lifts.get(song_key)
        if lift is not None and day >= lift.start_day:
            level *= 1.0 + 3.0 * lift.relative_lift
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
            rows.extend(self._snapshots_of(video_id, start, end))
        return rows

    def _snapshots_of(self, video_id: str, start: datetime, end: datetime) -> list[VideoSnapshotRow]:
        video = self._videos[video_id]
        rows = []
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
        return VideoSnapshotRow(video_id, captured_at, views, round(views * 0.08), round(views * 0.004),
                                round(views * 0.01), "simulated")
