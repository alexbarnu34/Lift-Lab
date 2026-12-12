"""Writes rows into the tables Prisma owns. Never creates or alters tables (code first).

Table and column names are the snake_case names of src/dashboard/prisma/schema.prisma.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Iterable

import psycopg

from lift_lab.analysis.attribution import InfluencerLiftShareResult
from lift_lab.analysis.geolift import CityDailyEstimate, CityLiftSummaryResult
from lift_lab.config import read_database_url
from lift_lab.ports import DailyCityInputRow, DailySoundUsageRow, DailyStreamRow, VideoCityViewRow, VideoSnapshotRow


def new_id() -> str:
    """Text id like Prisma's cuid column expects (any unique string works)."""
    return uuid.uuid4().hex[:25]


def connect() -> psycopg.Connection:
    return psycopg.connect(read_database_url())


class DatabaseWriter:
    def __init__(self, connection: psycopg.Connection) -> None:
        self._connection = connection

    def _execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        self._connection.execute(sql, params)

    def clear_seeded_demo_rows(
        self, campaign_ids: Iterable[str], hashtags: Iterable[str], song_ids: Iterable[str]
    ) -> None:
        """Remove prior seeded campaigns (cascades to children) and simulated song series before reseeding."""
        self._execute(
            "DELETE FROM campaign WHERE is_seeded = TRUE AND id = ANY(%s) AND hashtag = ANY(%s)",
            (list(campaign_ids), list(hashtags)),
        )
        song_list = list(song_ids)
        if song_list:
            self._execute(
                "DELETE FROM daily_stream WHERE song_id = ANY(%s) AND source = 'simulated'::data_source",
                (song_list,),
            )
            self._execute(
                "DELETE FROM daily_sound_usage WHERE song_id = ANY(%s) AND source = 'simulated'::data_source",
                (song_list,),
            )

    def clear_chart_demo_campaigns(self, campaign_ids: Iterable[str], hashtags: Iterable[str]) -> None:
        """Remove this job's own earlier campaigns (same stable id AND hashtag); children cascade. Real charts stay."""
        self._execute(
            "DELETE FROM campaign WHERE id = ANY(%s) AND hashtag = ANY(%s)",
            (list(campaign_ids), list(hashtags)),
        )

    def clear_unlinked_demo_creators(self, email_domain: str) -> None:
        """Remove made-up creators (reserved demo domain) that no campaign links to any more."""
        self._execute(
            "DELETE FROM influencer i WHERE i.email LIKE %s "
            "AND NOT EXISTS (SELECT 1 FROM campaign_influencer ci WHERE ci.influencer_id = i.id)",
            ("%" + email_domain,),
        )

    def clear_campaign_analysis(self, campaign_id: str, kind: str | None = None) -> None:
        """Clear stored waves/anomalies/timings and the verdict of `kind` so re-running analysis is idempotent."""
        self._execute(
            "DELETE FROM anomaly WHERE video_id IN (SELECT id FROM video WHERE campaign_id = %s)",
            (campaign_id,),
        )
        # Deleting wave cascades to timing_check.
        self._execute("DELETE FROM wave WHERE campaign_id = %s", (campaign_id,))
        if kind is None:
            self._execute("DELETE FROM verdict WHERE campaign_id = %s", (campaign_id,))
            self._execute("DELETE FROM lift_estimate WHERE campaign_id = %s", (campaign_id,))
        else:
            self._execute(
                "DELETE FROM verdict WHERE campaign_id = %s AND kind = %s::verdict_kind",
                (campaign_id, kind),
            )
            self._execute(
                "DELETE FROM lift_estimate WHERE campaign_id = %s "
                "AND id NOT IN (SELECT lift_estimate_id FROM verdict WHERE campaign_id = %s)",
                (campaign_id, campaign_id),
            )

    def upsert_label_user(self, email: str, password_hash: str, label_name: str, id: str | None = None) -> str:
        candidate_id = id or new_id()
        with self._connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO label_user (id, email, password_hash, label_name) VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (email) DO UPDATE "
                "SET email = label_user.email "
                "RETURNING id",
                (candidate_id, email, password_hash, label_name),
            )
            row = cursor.fetchone()
            assert row is not None
            return str(row[0])

    def insert_label_user(self, email: str, password_hash: str, label_name: str, id: str | None = None) -> str:
        return self.upsert_label_user(email, password_hash, label_name, id=id)

    def upsert_song(
        self,
        title: str,
        artist: str,
        id: str | None = None,
        spotify_id: str | None = None,
        chartex_sound_id: str | None = None,
    ) -> str:
        song_id = id or new_id()
        self._execute(
            "INSERT INTO song (id, title, artist, spotify_id, chartex_sound_id) VALUES (%s, %s, %s, %s, %s) "
            "ON CONFLICT (id) DO UPDATE "
            "SET title = EXCLUDED.title, artist = EXCLUDED.artist, "
            "spotify_id = COALESCE(EXCLUDED.spotify_id, song.spotify_id), "
            "chartex_sound_id = COALESCE(EXCLUDED.chartex_sound_id, song.chartex_sound_id)",
            (song_id, title, artist, spotify_id, chartex_sound_id),
        )
        return song_id

    def insert_song(
        self,
        title: str,
        artist: str,
        id: str | None = None,
        spotify_id: str | None = None,
        chartex_sound_id: str | None = None,
    ) -> str:
        return self.upsert_song(title, artist, id=id, spotify_id=spotify_id, chartex_sound_id=chartex_sound_id)

    def insert_daily_streams(self, song_id: str, rows: Iterable[DailyStreamRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO daily_stream (song_id, date, streams, rank, source) "
                "VALUES (%s, %s, %s, %s, %s::data_source) "
                "ON CONFLICT (song_id, date) DO UPDATE "
                "SET streams = EXCLUDED.streams, rank = EXCLUDED.rank, source = EXCLUDED.source",
                [(song_id, r.day, r.streams, r.rank, r.source) for r in rows],
            )

    def insert_sound_usage(self, song_id: str, rows: Iterable[DailySoundUsageRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO daily_sound_usage (song_id, date, platform, creates, views, source) "
                "VALUES (%s, %s, %s::platform, %s, %s, %s::data_source) "
                "ON CONFLICT (song_id, date, platform) DO UPDATE "
                "SET creates = EXCLUDED.creates, views = EXCLUDED.views, source = EXCLUDED.source",
                [(song_id, r.day, r.platform, r.creates, r.views, r.source) for r in rows],
            )

    def insert_campaign(
        self,
        owner_id: str,
        song_id: str,
        title: str,
        hashtag: str,
        start: date,
        duration_days: int,
        is_seeded: bool,
        id: str | None = None,
    ) -> str:
        campaign_id = id or new_id()
        self._execute(
            "INSERT INTO campaign (id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (campaign_id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded),
        )
        return campaign_id

    def insert_target(self, campaign_id: str, metric: str, goal: float, id: str | None = None) -> str:
        target_id = id or new_id()
        self._execute(
            "INSERT INTO campaign_target (id, campaign_id, metric, goal) "
            "VALUES (%s, %s, %s::target_metric, %s) "
            "ON CONFLICT (campaign_id, metric) DO UPDATE SET goal = EXCLUDED.goal",
            (target_id, campaign_id, metric, goal),
        )
        return target_id

    def insert_control_song(self, campaign_id: str, song_id: str, reason: str, is_weak: bool = False) -> None:
        self._execute(
            "INSERT INTO control_song (campaign_id, song_id, reason, is_weak) VALUES (%s, %s, %s, %s) "
            "ON CONFLICT (campaign_id, song_id) DO UPDATE "
            "SET reason = EXCLUDED.reason, is_weak = EXCLUDED.is_weak",
            (campaign_id, song_id, reason, is_weak),
        )

    def upsert_influencer(
        self,
        email: str,
        display_name: str | None = None,
        tiktok_open_id: str | None = None,
        id: str | None = None,
    ) -> str:
        candidate_id = id or new_id()
        with self._connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO influencer (id, tiktok_open_id, email, display_name) VALUES (%s, %s, %s, %s) "
                "ON CONFLICT (email) DO UPDATE "
                "SET tiktok_open_id = COALESCE(EXCLUDED.tiktok_open_id, influencer.tiktok_open_id), "
                "display_name = COALESCE(EXCLUDED.display_name, influencer.display_name) "
                "RETURNING id",
                (candidate_id, tiktok_open_id, email, display_name),
            )
            row = cursor.fetchone()
            assert row is not None
            return str(row[0])

    def insert_influencer(
        self,
        email: str,
        display_name: str | None = None,
        tiktok_open_id: str | None = None,
        id: str | None = None,
    ) -> str:
        return self.upsert_influencer(email, display_name=display_name, tiktok_open_id=tiktok_open_id, id=id)

    def insert_campaign_influencer(
        self,
        campaign_id: str,
        influencer_id: str,
        status: str,
        invite_token: str,
        invited_at: datetime,
        joined_at: datetime | None = None,
    ) -> None:
        self._execute(
            "INSERT INTO campaign_influencer (campaign_id, influencer_id, status, invite_token, invited_at, joined_at) "
            "VALUES (%s, %s, %s::invite_status, %s, %s, %s) "
            "ON CONFLICT (campaign_id, influencer_id) DO UPDATE "
            "SET status = EXCLUDED.status, invite_token = EXCLUDED.invite_token, "
            "invited_at = EXCLUDED.invited_at, joined_at = EXCLUDED.joined_at",
            (campaign_id, influencer_id, status, invite_token, invited_at, joined_at),
        )

    def insert_video(
        self,
        tiktok_video_id: str,
        influencer_id: str,
        campaign_id: str,
        posted_at: datetime,
        share_url: str,
        description: str,
        linked_by: str,
        source: str,
        id: str | None = None,
    ) -> str:
        candidate_id = id or new_id()
        with self._connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO video (id, tiktok_video_id, influencer_id, campaign_id, posted_at, share_url, "
                "description, linked_by, source) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s::link_method, %s::data_source) "
                "ON CONFLICT (tiktok_video_id) DO UPDATE "
                "SET campaign_id = EXCLUDED.campaign_id, share_url = EXCLUDED.share_url, "
                "description = EXCLUDED.description, source = EXCLUDED.source "
                "RETURNING id",
                (
                    candidate_id,
                    tiktok_video_id,
                    influencer_id,
                    campaign_id,
                    posted_at,
                    share_url,
                    description,
                    linked_by,
                    source,
                ),
            )
            row = cursor.fetchone()
            assert row is not None
            return str(row[0])

    def insert_snapshots(self, video_id: str, rows: Iterable[VideoSnapshotRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO video_snapshot (id, video_id, captured_at, views, likes, comments, shares, source) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s::data_source)",
                [(new_id(), video_id, r.captured_at, r.views, r.likes, r.comments, r.shares, r.source) for r in rows],
            )

    def insert_wave(self, campaign_id: str, day: date, size: float, id: str | None = None) -> str:
        wave_id = id or new_id()
        self._execute("INSERT INTO wave (id, campaign_id, date, size) VALUES (%s, %s, %s, %s)", (wave_id, campaign_id, day, size))
        return wave_id

    def insert_anomaly(
        self,
        video_id: str,
        wave_id: str | None,
        detected_at: datetime,
        times_above_normal: float,
        id: str | None = None,
    ) -> str:
        anomaly_id = id or new_id()
        self._execute(
            "INSERT INTO anomaly (id, video_id, wave_id, detected_at, times_above_normal) VALUES (%s, %s, %s, %s, %s)",
            (anomaly_id, video_id, wave_id, detected_at, times_above_normal),
        )
        return anomaly_id

    def insert_timing_check(self, wave_id: str, result: str, id: str | None = None) -> str:
        check_id = id or new_id()
        self._execute(
            "INSERT INTO timing_check (id, wave_id, result) VALUES (%s, %s, %s::timing_result)",
            (check_id, wave_id, result),
        )
        return check_id

    def insert_lift_estimate(
        self,
        campaign_id: str,
        extra_streams_per_day: float,
        low: float,
        high: float,
        method: str,
        id: str | None = None,
        computed_at: datetime | None = None,
        positive_share: float | None = None,
    ) -> str:
        estimate_id = id or new_id()
        if computed_at is None:
            self._execute(
                "INSERT INTO lift_estimate (id, campaign_id, extra_streams_per_day, low, high, method, positive_share) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (estimate_id, campaign_id, extra_streams_per_day, low, high, method, positive_share),
            )
        else:
            self._execute(
                "INSERT INTO lift_estimate (id, campaign_id, extra_streams_per_day, low, high, method, positive_share, "
                "computed_at) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                (estimate_id, campaign_id, extra_streams_per_day, low, high, method, positive_share, computed_at),
            )
        return estimate_id

    def insert_verdict(
        self,
        campaign_id: str,
        lift_estimate_id: str,
        kind: str,
        situation: str,
        social_size: str,
        reason: str,
        id: str | None = None,
        computed_at: datetime | None = None,
    ) -> str:
        verdict_id = id or new_id()
        if computed_at is None:
            self._execute(
                "INSERT INTO verdict (id, campaign_id, lift_estimate_id, kind, situation, social_size, reason) "
                "VALUES (%s, %s, %s, %s::verdict_kind, %s::situation, %s, %s)",
                (verdict_id, campaign_id, lift_estimate_id, kind, situation, social_size, reason),
            )
        else:
            self._execute(
                "INSERT INTO verdict (id, campaign_id, lift_estimate_id, kind, situation, social_size, reason, computed_at) "
                "VALUES (%s, %s, %s, %s::verdict_kind, %s::situation, %s, %s, %s)",
                (verdict_id, campaign_id, lift_estimate_id, kind, situation, social_size, reason, computed_at),
            )
        return verdict_id

    def clear_city_geolift(self, campaign_id: str) -> None:
        self._execute("DELETE FROM simulated_country_day WHERE campaign_id = %s", (campaign_id,))
        self._execute("DELETE FROM country_lift_estimate WHERE campaign_id = %s", (campaign_id,))

    def insert_city_daily_metrics(self, campaign_id: str, rows: Iterable[CityDailyEstimate]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO simulated_country_day "
                "(campaign_id, country, country_code, date, views, share, streams, baseline, extra, anomaly) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [(campaign_id, r.city, r.country, r.day, r.tiktok_views, r.tiktok_views_share,
                  r.spotify_streams, r.counterfactual_streams, r.predicted_extra_streams, bool(r.is_anomaly))
                 for r in rows if r.source == "simulated"],
            )

    def insert_simulated_country_days(self, campaign_id: str, rows: Iterable[DailyCityInputRow]) -> None:
        """A simulated country panel for a campaign. baseline/extra hold the pre-campaign average and the gap
        to it, plain context only: the app estimates its own counterfactual from the streams."""
        rows = [r for r in rows if r.source == "simulated"]
        pre_level: dict[str, float] = {}
        first_day = min((r.day for r in rows), default=None)
        for code in {r.country for r in rows}:
            pre = [r.spotify_streams for r in rows if r.country == code and first_day and (r.day - first_day).days < 14]
            pre_level[code] = sum(pre) / len(pre) if pre else 0.0
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO simulated_country_day "
                "(campaign_id, country, country_code, date, views, share, streams, baseline, extra, anomaly) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, false)",
                [(campaign_id, r.city, r.country, r.day, r.tiktok_views, r.tiktok_views_share, r.spotify_streams,
                  pre_level[r.country], r.spotify_streams - pre_level[r.country]) for r in rows],
            )

    def insert_city_lift_estimates(
        self,
        campaign_id: str,
        rows: Iterable[CityLiftSummaryResult],
        computed_at: datetime | None = None,
    ) -> None:
        ts = computed_at or datetime.utcnow()
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO country_lift_estimate (id, campaign_id, country, country_code, tiktok_views_share, "
                "total_tiktok_views, total_keyword_searches, top_keywords, spotify_extra_per_day, "
                "youtube_extra_per_day, extra_streams_per_day, low, high, lift_percent, is_converting, "
                "anomaly_days, method, source, computed_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::data_source, %s) "
                "ON CONFLICT (campaign_id, country_code) DO UPDATE SET "
                "country = EXCLUDED.country, tiktok_views_share = EXCLUDED.tiktok_views_share, "
                "total_tiktok_views = EXCLUDED.total_tiktok_views, "
                "total_keyword_searches = EXCLUDED.total_keyword_searches, top_keywords = EXCLUDED.top_keywords, "
                "spotify_extra_per_day = EXCLUDED.spotify_extra_per_day, "
                "youtube_extra_per_day = EXCLUDED.youtube_extra_per_day, "
                "extra_streams_per_day = EXCLUDED.extra_streams_per_day, low = EXCLUDED.low, high = EXCLUDED.high, "
                "lift_percent = EXCLUDED.lift_percent, is_converting = EXCLUDED.is_converting, "
                "anomaly_days = EXCLUDED.anomaly_days, method = EXCLUDED.method, source = EXCLUDED.source, "
                "computed_at = EXCLUDED.computed_at",
                [
                    (
                        new_id(),
                        campaign_id,
                        r.city,
                        r.country,
                        r.tiktok_views_share,
                        r.total_tiktok_views,
                        None,
                        "",
                        r.extra_streams_per_day,
                        None,
                        r.extra_streams_per_day,
                        r.low,
                        r.high,
                        r.lift_percent,
                        r.is_converting,
                        r.anomaly_days,
                        r.method,
                        r.source,
                        ts,
                    )
                    for r in rows
                ],
            )

    def insert_video_city_views(self, video_id: str, rows: Iterable[VideoCityViewRow]) -> None:
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO video_city_daily_view (video_id, city, country, date, views, source) "
                "VALUES (%s, %s, %s, %s, %s, %s::data_source) "
                "ON CONFLICT (video_id, city, date) DO UPDATE SET "
                "country = EXCLUDED.country, views = EXCLUDED.views, source = EXCLUDED.source",
                [(video_id, r.city, r.country, r.day, r.views, r.source) for r in rows],
            )

    def clear_influencer_lift_shares(self, campaign_id: str) -> None:
        self._execute("DELETE FROM influencer_lift_share WHERE campaign_id = %s", (campaign_id,))

    def insert_influencer_lift_shares(
        self,
        campaign_id: str,
        rows: Iterable[InfluencerLiftShareResult],
        computed_at: datetime | None = None,
    ) -> None:
        ts = computed_at or datetime.utcnow()
        with self._connection.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO influencer_lift_share (id, campaign_id, influencer_id, lift_share, low, high, "
                "lead_probability, confidence, city_lift_explained, converting_views_share, total_views, "
                "method, source, computed_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::data_source, %s)",
                [
                    (
                        new_id(),
                        campaign_id,
                        r.influencer_id,
                        r.lift_share,
                        r.low,
                        r.high,
                        r.lead_probability,
                        r.confidence,
                        r.city_lift_explained,
                        r.converting_views_share,
                        r.total_views,
                        r.method,
                        r.source,
                        ts,
                    )
                    for r in rows
                ],
            )
