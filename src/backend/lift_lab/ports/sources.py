"""Data source ports. Rows mirror the Prisma tables (src/dashboard/prisma/schema.prisma)."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

DataSource = Literal["kworb", "chartex", "tiktok", "simulated"]
Platform = Literal["tiktok", "instagram"]


@dataclass(frozen=True)
class DailyStreamRow:
    """One song, one day, Romania. A day off the chart is simply absent (never zero)."""
    song_key: str
    day: date
    streams: int
    rank: int | None
    source: DataSource


@dataclass(frozen=True)
class DailySoundUsageRow:
    song_key: str
    day: date
    platform: Platform
    creates: int
    views: int | None
    source: DataSource


@dataclass(frozen=True)
class VideoSnapshotRow:
    """Lifetime totals of one video at one moment (TikTok Display API gives totals, not history)."""
    tiktok_video_id: str
    captured_at: datetime
    views: int
    likes: int
    comments: int
    shares: int
    source: DataSource


@dataclass(frozen=True)
class DailyCityInputRow:
    """One song, one city, one day: daily TikTok location share & views paired with daily city Spotify streams."""
    song_key: str
    city: str
    country: str
    day: date
    spotify_streams: int
    tiktok_views_share: float  # 0..1 share of that day's campaign TikTok views occurring in this city
    tiktok_views: int
    source: DataSource


class StreamSource(ABC):
    @abstractmethod
    def fetch_daily_streams(self, song_key: str, start: date, end: date) -> list[DailyStreamRow]:
        """Daily Romanian streams for one song between start and end (inclusive)."""


class SoundUsageSource(ABC):
    @abstractmethod
    def fetch_daily_sound_usage(self, song_key: str, start: date, end: date) -> list[DailySoundUsageRow]:
        """Daily creates (and views if known) of the song's sound in Romania."""


class VideoStatsSource(ABC):
    @abstractmethod
    def fetch_snapshots(self, tiktok_video_ids: list[str], start: datetime, end: datetime) -> list[VideoSnapshotRow]:
        """Snapshots of the given videos between start and end."""


class CityPanelSource(ABC):
    @abstractmethod
    def fetch_daily_city_panel(self, song_key: str, start: date, end: date) -> list[DailyCityInputRow]:
        """Daily city-level Spotify streams and TikTok location view shares/counts between start and end."""
