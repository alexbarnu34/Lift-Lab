"""Reads stored rows from the tables Prisma owns for analysis and chatbot summary export."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

import psycopg

from lift_lab.ports.sources import (
    DailyCityInputRow,
    DailyStreamRow,
    DataSource,
    VideoCityViewRow,
    VideoSnapshotRow,
)


class CampaignNotFoundError(LookupError):
    """No campaign exists with the requested id."""


@dataclass(frozen=True)
class CampaignAnalysisInputs:
    campaign_id: str
    song_id: str
    title: str
    start: date
    duration_days: int
    campaign_streams: list[DailyStreamRow]
    control_streams: list[list[DailyStreamRow]]
    weak_control_flags: list[bool]
    snapshots: list[VideoSnapshotRow]
    video_ids: dict[str, str]  # tiktok_video_id -> video.id
    city_rows: list[DailyCityInputRow]
    video_city_rows: list[VideoCityViewRow] = field(default_factory=list)
    influencer_by_video: dict[str, str] = field(default_factory=dict)  # tiktok_video_id -> influencer.id


class DatabaseReader:
    def __init__(self, connection: psycopg.Connection) -> None:
        self._connection = connection

    def find_song_id(self, artist: str, title: str) -> str:
        """The catalog song with this exact artist and title; the chart history hangs off its id."""
        with self._connection.cursor() as cursor:
            cursor.execute("SELECT id FROM song WHERE artist = %s AND title = %s ORDER BY id LIMIT 1", (artist, title))
            row = cursor.fetchone()
        if row is None:
            raise LookupError(f"Song not in the catalog: {artist} - {title}")
        return str(row[0])

    def read_campaign_analysis_inputs(
        self, campaign_id: str, cutoff_day: date | None = None
    ) -> CampaignAnalysisInputs:
        with self._connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, song_id, title, start, duration_days, is_seeded FROM campaign WHERE id = %s",
                (campaign_id,),
            )
            campaign_row = cursor.fetchone()
            if campaign_row is None:
                raise CampaignNotFoundError(f"Campaign {campaign_id!r} does not exist")
            _, song_id, title, start_day, duration_days, is_seeded = campaign_row
            if not is_seeded:
                raise ValueError("Use the dashboard analyzer for live campaigns. Python replay is for simulations.")
            campaign_end = start_day + timedelta(days=int(duration_days) - 1)
            end_day = min(campaign_end, cutoff_day) if cutoff_day is not None else campaign_end

            cursor.execute(
                "SELECT song_id, is_weak FROM control_song WHERE campaign_id = %s ORDER BY song_id",
                (campaign_id,),
            )
            controls = [(str(row[0]), bool(row[1])) for row in cursor.fetchall()]

            song_streams = self._read_streams_for_song(cursor, str(song_id), end_day)
            control_streams = [self._read_streams_for_song(cursor, cid, end_day) for cid, _ in controls]
            weak_flags = [flag for _, flag in controls]

            cursor.execute(
                "SELECT id, tiktok_video_id, influencer_id FROM video WHERE campaign_id = %s ORDER BY id",
                (campaign_id,),
            )
            video_rows = cursor.fetchall()
            video_ids = {str(tiktok_id): str(vid) for vid, tiktok_id, _ in video_rows}
            influencer_by_video = {str(tiktok_id): str(person) for _, tiktok_id, person in video_rows}

            end_dt = datetime.combine(end_day, datetime.max.time())
            cursor.execute(
                "SELECT v.tiktok_video_id, vs.captured_at, vs.views, vs.likes, vs.comments, vs.shares, vs.source::text "
                "FROM video_snapshot vs "
                "JOIN video v ON v.id = vs.video_id "
                "WHERE v.campaign_id = %s AND vs.captured_at <= %s "
                "ORDER BY vs.captured_at ASC",
                (campaign_id, end_dt),
            )
            snapshots = [
                VideoSnapshotRow(
                    tiktok_video_id=str(row[0]),
                    captured_at=row[1],
                    views=int(row[2]),
                    likes=int(row[3]),
                    comments=int(row[4]),
                    shares=int(row[5]),
                    source=_as_source(str(row[6])),
                )
                for row in cursor.fetchall()
            ]
            city_rows = self._read_city_rows_for_campaign(cursor, str(campaign_id), str(song_id), end_day)
            video_city_rows = self._read_video_city_views(cursor, str(campaign_id), end_day)

        return CampaignAnalysisInputs(
            campaign_id=str(campaign_id),
            song_id=str(song_id),
            title=str(title),
            start=start_day,
            duration_days=int(duration_days),
            campaign_streams=song_streams,
            control_streams=control_streams,
            weak_control_flags=weak_flags,
            snapshots=snapshots,
            video_ids=video_ids,
            city_rows=city_rows,
            video_city_rows=video_city_rows,
            influencer_by_video=influencer_by_video,
        )

    def read_stored_campaign_summary(self, campaign_id: str, reference_day: date | None = None) -> dict[str, Any]:
        """Build CampaignSummaryForAI from stored database rows only (the chatbot never computes lift)."""
        today = reference_day or date.today()
        with self._connection.cursor() as cursor:
            cursor.execute(
                "SELECT c.title, s.title, s.artist, c.start, c.duration_days, c.song_id "
                "FROM campaign c JOIN song s ON s.id = c.song_id WHERE c.id = %s",
                (campaign_id,),
            )
            header = cursor.fetchone()
            if header is None:
                raise CampaignNotFoundError(f"Campaign {campaign_id!r} does not exist")
            title, song_title, artist, start_day, duration_days, song_id = header
            duration_days = int(duration_days)
            campaign_end = start_day + timedelta(days=duration_days)
            effective_end = min(today, campaign_end)
            elapsed_ratio = _time_elapsed_ratio(start_day, duration_days, today)
            is_finished = today >= campaign_end

            sources: set[str] = set()
            stream_source = self._dominant_source(
                cursor,
                "SELECT source::text FROM daily_stream WHERE song_id = %s ORDER BY date DESC LIMIT 1",
                (song_id,),
            )
            if stream_source:
                sources.add(stream_source)

            joined, invited = self._read_invite_counts(cursor, campaign_id)
            video_count, total_views, video_source = self._read_latest_video_totals(
                cursor, campaign_id, start_day, min(today + timedelta(days=1), campaign_end)
            )
            if video_source:
                sources.add(video_source)

            creates_total, usage_source = self._read_tiktok_creates(
                cursor, str(song_id), start_day, min(today, campaign_end - timedelta(days=1))
            )
            if usage_source:
                sources.add(usage_source)

            waves = self._read_waves(cursor, campaign_id)
            city_geolift = self._read_city_geolift(cursor, campaign_id)
            verdict_dict, lift_dict, observed_total = self._read_latest_verdict_and_lift(
                cursor, campaign_id, prefer_final=is_finished, lift_source=stream_source or "simulated"
            )
            targets = self._read_targets(
                cursor=cursor,
                campaign_id=campaign_id,
                joined=joined,
                total_views=total_views if video_source else None,
                video_source=video_source or ("simulated" if stream_source == "simulated" else "tiktok"),
                creates_total=creates_total,
                usage_source=usage_source or ("simulated" if stream_source == "simulated" else "chartex"),
                lift_dict=lift_dict,
                observed_total=observed_total,
                days_running=max(0, (effective_end - start_day).days),
            )

        ordered_sources = sorted(sources) if sources else ["simulated"]
        summary: dict[str, Any] = {
            "campaign": {
                "title": str(title),
                "song": str(song_title),
                "artist": str(artist),
                "start": start_day.isoformat(),
                "durationDays": duration_days,
                "timeElapsedRatio": elapsed_ratio,
            },
            "targets": targets,
            "waves": waves,
            "lift": lift_dict,
            "verdict": verdict_dict,
            "influencers": {"joined": joined, "invited": invited, "videos": video_count},
            "sources": ordered_sources,
        }
        if city_geolift:
            summary["countryGeoLift"] = city_geolift
        return summary

    @staticmethod
    def _read_city_rows_for_campaign(
        cursor: psycopg.Cursor, campaign_id: str, song_id: str, end_day: date
    ) -> list[DailyCityInputRow]:
        cursor.execute(
            "SELECT country, country_code, date, streams, share, views FROM simulated_country_day "
            "WHERE campaign_id = %s AND date <= %s ORDER BY country_code, date",
            (campaign_id, end_day),
        )
        return [
            DailyCityInputRow(song_key=song_id, city=str(row[0]), country=str(row[1]),
                              day=row[2], spotify_streams=int(row[3]), tiktok_views_share=float(row[4]),
                              tiktok_views=int(row[5]), source="simulated")
            for row in cursor.fetchall()
        ]

    @staticmethod
    def _read_video_city_views(cursor: psycopg.Cursor, campaign_id: str, end_day: date) -> list[VideoCityViewRow]:
        cursor.execute(
            "SELECT v.tiktok_video_id, vc.city, vc.country, vc.date, vc.views, vc.source::text "
            "FROM video_city_daily_view vc JOIN video v ON v.id = vc.video_id "
            "WHERE v.campaign_id = %s AND vc.date <= %s ORDER BY vc.date ASC",
            (campaign_id, end_day),
        )
        return [
            VideoCityViewRow(
                tiktok_video_id=str(row[0]),
                city=str(row[1]),
                country=str(row[2]),
                day=row[3],
                views=int(row[4]),
                source=_as_source(str(row[5])),
            )
            for row in cursor.fetchall()
        ]

    @staticmethod
    def _read_city_geolift(cursor: psycopg.Cursor, campaign_id: str) -> list[dict[str, Any]]:
        cursor.execute(
            "SELECT country, country_code, tiktok_views_share, total_tiktok_views, total_keyword_searches, "
            "top_keywords, spotify_extra_per_day, youtube_extra_per_day, extra_streams_per_day, "
            "low, high, lift_percent, is_converting, anomaly_days, method, source::text "
            "FROM country_lift_estimate WHERE campaign_id = %s "
            "AND (source = 'simulated' OR method = 'spotify_matched_log_gap_v2') "
            "ORDER BY is_converting DESC, extra_streams_per_day DESC",
            (campaign_id,),
        )
        return [
            {
                "country": str(r[0]),
                "countryCode": str(r[1]),
                "tiktokViewsShare": float(r[2]) if r[2] is not None else None,
                "totalTiktokViews": int(r[3]) if r[3] is not None else None,
                "totalKeywordSearches": None,
                "topKeywords": [s.strip() for s in str(r[5]).split("|") if s.strip()],
                "spotifyExtraPerDay": round(float(r[6])) if float(r[6]).is_integer() else float(r[6]),
                "youtubeExtraPerDay": None,
                "extraStreamsPerDay": round(float(r[8])) if float(r[8]).is_integer() else float(r[8]),
                "low": round(float(r[9])) if float(r[9]).is_integer() else float(r[9]),
                "high": round(float(r[10])) if float(r[10]).is_integer() else float(r[10]),
                "liftPercent": float(r[11]),
                "isConverting": bool(r[12]),
                "anomalyDays": int(r[13]),
                "method": str(r[14]),
                "source": str(r[15]),
            }
            for r in cursor.fetchall()
        ]

    @staticmethod
    def _read_streams_for_song(cursor: psycopg.Cursor, song_id: str, end_day: date) -> list[DailyStreamRow]:
        cursor.execute(
            "SELECT date, streams, rank, source::text FROM daily_stream "
            "WHERE song_id = %s AND date <= %s ORDER BY date ASC",
            (song_id, end_day),
        )
        return [
            DailyStreamRow(
                song_key=song_id,
                day=row[0],
                streams=int(row[1]),
                rank=int(row[2]) if row[2] is not None else None,
                source=_as_source(str(row[3])),
            )
            for row in cursor.fetchall()
        ]

    @staticmethod
    def _dominant_source(cursor: psycopg.Cursor, sql: str, params: tuple[Any, ...]) -> str | None:
        cursor.execute(sql, params)
        row = cursor.fetchone()
        return str(row[0]) if row is not None else None

    @staticmethod
    def _read_invite_counts(cursor: psycopg.Cursor, campaign_id: str) -> tuple[int, int]:
        cursor.execute(
            "SELECT status::text, COUNT(*) FROM campaign_influencer WHERE campaign_id = %s GROUP BY status",
            (campaign_id,),
        )
        counts = {str(status): int(cnt) for status, cnt in cursor.fetchall()}
        return counts.get("joined", 0), counts.get("invited", 0)

    @staticmethod
    def _read_latest_video_totals(
        cursor: psycopg.Cursor, campaign_id: str, start_day: date, end_exclusive: date
    ) -> tuple[int, int, str | None]:
        cursor.execute(
            "SELECT DISTINCT ON (v.id) vs.views, vs.source::text "
            "FROM video v LEFT JOIN video_snapshot vs ON vs.video_id=v.id "
            "AND vs.captured_at >= v.posted_at AND vs.captured_at < %s "
            "WHERE v.campaign_id=%s AND v.posted_at >= %s AND v.posted_at < %s "
            "ORDER BY v.id, vs.captured_at DESC",
            (end_exclusive, campaign_id, start_day, end_exclusive),
        )
        rows = cursor.fetchall()
        if not rows or any(r[0] is None for r in rows):
            return len(rows), 0, None
        return len(rows), sum(int(r[0]) for r in rows), str(rows[0][1])

    @staticmethod
    def _read_tiktok_creates(
        cursor: psycopg.Cursor, song_id: str, start_day: date, end_day: date
    ) -> tuple[int | None, str | None]:
        cursor.execute(
            "SELECT SUM(creates), MAX(source::text), COUNT(*) FROM daily_sound_usage "
            "WHERE song_id = %s AND platform = 'tiktok'::platform AND date >= %s AND date <= %s",
            (song_id, start_day, end_day),
        )
        row = cursor.fetchone()
        if row is None or int(row[2]) == 0 or row[0] is None:
            return None, None
        return int(row[0]), str(row[1])

    @staticmethod
    def _read_waves(cursor: psycopg.Cursor, campaign_id: str) -> list[dict[str, Any]]:
        cursor.execute(
            "SELECT w.date, w.size, tc.result::text "
            "FROM wave w LEFT JOIN timing_check tc ON tc.wave_id = w.id "
            "WHERE w.campaign_id = %s ORDER BY w.date ASC",
            (campaign_id,),
        )
        return [
            {"date": row[0].isoformat(), "size": float(row[1]), "timing": str(row[2]) if row[2] is not None else None}
            for row in cursor.fetchall()
        ]

    @staticmethod
    def _read_latest_verdict_and_lift(
        cursor: psycopg.Cursor, campaign_id: str, prefer_final: bool, lift_source: str
    ) -> tuple[dict[str, Any] | None, dict[str, Any] | None, float | None]:
        order_clause = (
            "ORDER BY (v.kind = 'final'::verdict_kind) DESC, v.computed_at DESC"
            if prefer_final
            else "ORDER BY v.computed_at DESC"
        )
        cursor.execute(
            f"SELECT v.kind::text, v.computed_at, v.social_size, v.situation::text, v.reason, "
            f"le.extra_streams_per_day, le.low, le.high, le.observed_extra_total "
            f"FROM verdict v JOIN lift_estimate le ON le.id = v.lift_estimate_id "
            f"WHERE v.campaign_id = %s AND le.method <> 'gbr_1y_multicountry_cloud' {order_clause} LIMIT 1",
            (campaign_id,),
        )
        row = cursor.fetchone()
        if row is None:
            cursor.execute(
                "SELECT extra_streams_per_day, low, high, observed_extra_total FROM lift_estimate "
                "WHERE campaign_id = %s AND method <> 'gbr_1y_multicountry_cloud' ORDER BY computed_at DESC LIMIT 1",
                (campaign_id,),
            )
            le_row = cursor.fetchone()
            if le_row is None:
                return None, None, None
            return None, _format_lift(float(le_row[0]), float(le_row[1]), float(le_row[2]), lift_source), le_row[3]

        kind, computed_at, social_size, situation, reason, extra, low, high, observed_total = row
        lift_dict = _format_lift(float(extra), float(low), float(high), lift_source)
        verdict_dict = {
            "kind": str(kind),
            "computedAt": computed_at.isoformat(),
            "socialSize": str(social_size),
            "conversion": lift_dict,
            "situation": str(situation),
            "recommendation": str(reason),
        }
        return verdict_dict, lift_dict, observed_total

    @staticmethod
    def _read_targets(
        cursor: psycopg.Cursor,
        campaign_id: str,
        joined: int,
        total_views: int | None,
        video_source: str,
        creates_total: int | None,
        usage_source: str,
        lift_dict: dict[str, Any] | None,
        observed_total: float | None,
        days_running: int,
    ) -> list[dict[str, Any]]:
        cursor.execute(
            "SELECT metric::text, goal FROM campaign_target WHERE campaign_id = %s ORDER BY id ASC",
            (campaign_id,),
        )
        extra_total: int | None = None
        lift_source = "simulated" if video_source == "simulated" else "kworb"
        if lift_dict is not None:
            lift_source = str(lift_dict["source"])
            if observed_total is not None:
                extra_total = round(observed_total)
            elif lift_source == "simulated":
                extra_total = round(float(lift_dict["extraStreamsPerDay"]) * days_running)

        current_by_metric: dict[str, tuple[int | None, str]] = {
            "influencers_joined": (joined, video_source),
            "campaign_views": (total_views, video_source),
            "sound_creates": (creates_total, usage_source),
            "extra_streams": (extra_total, lift_source),
        }
        cards: list[dict[str, Any]] = []
        for metric_raw, goal_raw in cursor.fetchall():
            metric = str(metric_raw)
            goal = float(goal_raw)
            val, src = current_by_metric.get(metric, (None, "simulated"))
            cards.append(
                {
                    "metric": metric,
                    "goal": goal,
                    "current": {"value": val, "source": src},
                    "status": _target_status(goal, val),
                }
            )
        return cards


def _format_lift(extra: float, low: float, high: float, source: str) -> dict[str, Any]:
    return {
        "extraStreamsPerDay": round(extra) if extra.is_integer() else extra,
        "low": round(low) if low.is_integer() else low,
        "high": round(high) if high.is_integer() else high,
        "noClearEffect": bool(low <= 0.0 <= high),
        "source": source,
    }


def _target_status(goal: float, current: int | float | None) -> str:
    """Mirrors calculateTargetStatus in src/dashboard/lib/domain/targetStatus.ts."""
    if current is None:
        return "not_started"
    return "completed" if current >= goal else "in_progress"


def _time_elapsed_ratio(start_day: date, duration_days: int, now_day: date) -> float:
    if duration_days <= 0:
        return 1.0
    ratio = (now_day - start_day).days / duration_days
    return round(max(0.0, min(1.0, ratio)), 3)


def _as_source(raw: str) -> DataSource:
    if raw not in ("kworb", "chartex", "tiktok", "simulated", "kaggle", "spotify_charts"):
        raise ValueError(f"Unknown data_source value {raw!r}")
    return raw  # type: ignore[return-value]
