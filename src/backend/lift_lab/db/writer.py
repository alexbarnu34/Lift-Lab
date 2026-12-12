"""Writes rows into the tables Prisma owns. Never creates or alters tables (code first).

Table and column names are the snake_case names of src/dashboard/prisma/schema.prisma.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Iterable

import psycopg

from lift_lab.config import read_database_url
from lift_lab.ports import DailySoundUsageRow, DailyStreamRow, VideoSnapshotRow


def new_id() -> str:
    """Text id like Prisma's cuid column expects (any unique string works)."""
    return uuid.uuid4().hex[:25]


def connect() -> psycopg.Connection:
    return psycopg.connect(read_database_url())


class DatabaseWriter:
    def __init__(self, connection: psycopg.Connection) -> None:
        self._connection = connection

    def _insert(self, sql: str, params: tuple[Any, ...]) -> None:
        self._connection.execute(sql, params)

    def insert_label_user(self, email: str, password_hash: str, label_name: str, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO label_user (id, email, password_hash, label_name) VALUES (%s, %s, %s, %s)",
                     (id, email, password_hash, label_name))
        return id

    def insert_song(self, title: str, artist: str, id: str | None = None,
                    spotify_id: str | None = None, chartex_sound_id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO song (id, title, artist, spotify_id, chartex_sound_id) VALUES (%s, %s, %s, %s, %s)",
                     (id, title, artist, spotify_id, chartex_sound_id))
        return id

    def insert_daily_streams(self, song_id: str, rows: Iterable[DailyStreamRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO daily_stream (song_id, date, streams, rank, source) VALUES (%s, %s, %s, %s, %s::data_source)",
                [(song_id, r.day, r.streams, r.rank, r.source) for r in rows])

    def insert_sound_usage(self, song_id: str, rows: Iterable[DailySoundUsageRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO daily_sound_usage (song_id, date, platform, creates, views, source) "
                "VALUES (%s, %s, %s::platform, %s, %s, %s::data_source)",
                [(song_id, r.day, r.platform, r.creates, r.views, r.source) for r in rows])

    def insert_campaign(self, owner_id: str, song_id: str, title: str, hashtag: str, start: date,
                        duration_days: int, is_seeded: bool, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO campaign (id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded) "
                     "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                     (id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded))
        return id

    def insert_target(self, campaign_id: str, metric: str, goal: float, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO campaign_target (id, campaign_id, metric, goal) VALUES (%s, %s, %s::target_metric, %s)",
                     (id, campaign_id, metric, goal))
        return id

    def insert_control_song(self, campaign_id: str, song_id: str, reason: str, is_weak: bool = False) -> None:
        self._insert("INSERT INTO control_song (campaign_id, song_id, reason, is_weak) VALUES (%s, %s, %s, %s)",
                     (campaign_id, song_id, reason, is_weak))

    def insert_influencer(self, email: str, display_name: str | None = None, tiktok_open_id: str | None = None,
                          id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO influencer (id, tiktok_open_id, email, display_name) VALUES (%s, %s, %s, %s)",
                     (id, tiktok_open_id, email, display_name))
        return id

    def insert_campaign_influencer(self, campaign_id: str, influencer_id: str, status: str, invite_token: str,
                                   invited_at: datetime, joined_at: datetime | None = None) -> None:
        self._insert("INSERT INTO campaign_influencer (campaign_id, influencer_id, status, invite_token, invited_at, joined_at) "
                     "VALUES (%s, %s, %s::invite_status, %s, %s, %s)",
                     (campaign_id, influencer_id, status, invite_token, invited_at, joined_at))

    def insert_video(self, tiktok_video_id: str, influencer_id: str, campaign_id: str, posted_at: datetime,
                     share_url: str, description: str, linked_by: str, source: str, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO video (id, tiktok_video_id, influencer_id, campaign_id, posted_at, share_url, "
                     "description, linked_by, source) "
                     "VALUES (%s, %s, %s, %s, %s, %s, %s, %s::link_method, %s::data_source)",
                     (id, tiktok_video_id, influencer_id, campaign_id, posted_at, share_url, description, linked_by, source))
        return id

    def insert_snapshots(self, video_id: str, rows: Iterable[VideoSnapshotRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO video_snapshot (id, video_id, captured_at, views, likes, comments, shares, source) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s::data_source)",
                [(new_id(), video_id, r.captured_at, r.views, r.likes, r.comments, r.shares, r.source) for r in rows])

    def insert_wave(self, campaign_id: str, day: date, size: float, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO wave (id, campaign_id, date, size) VALUES (%s, %s, %s, %s)", (id, campaign_id, day, size))
        return id

    def insert_anomaly(self, video_id: str, wave_id: str | None, detected_at: datetime,
                       times_above_normal: float, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO anomaly (id, video_id, wave_id, detected_at, times_above_normal) "
                     "VALUES (%s, %s, %s, %s, %s)", (id, video_id, wave_id, detected_at, times_above_normal))
        return id

    def insert_timing_check(self, wave_id: str, result: str, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO timing_check (id, wave_id, result) VALUES (%s, %s, %s::timing_result)",
                     (id, wave_id, result))
        return id

    def insert_lift_estimate(self, campaign_id: str, extra_streams_per_day: float, low: float, high: float,
                             method: str, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO lift_estimate (id, campaign_id, extra_streams_per_day, low, high, method) "
                     "VALUES (%s, %s, %s, %s, %s, %s)", (id, campaign_id, extra_streams_per_day, low, high, method))
        return id

    def insert_verdict(self, campaign_id: str, lift_estimate_id: str, kind: str, situation: str,
                       social_size: str, reason: str, id: str | None = None) -> str:
        id = id or new_id()
        self._insert("INSERT INTO verdict (id, campaign_id, lift_estimate_id, kind, situation, social_size, reason) "
                     "VALUES (%s, %s, %s, %s::verdict_kind, %s::situation, %s, %s)",
                     (id, campaign_id, lift_estimate_id, kind, situation, social_size, reason))
        return id
