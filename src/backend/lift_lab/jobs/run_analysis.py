"""Entry point: analyse one campaign and write waves, timing checks, lift estimate and verdict.

    python -m lift_lab.jobs.run_analysis --campaign-id ID [--kind intermediate|final] [--as-of YYYY-MM-DD]
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date, datetime

import pandas as pd
import psycopg

from lift_lab.analysis.attribution import InfluencerLiftShareResult, attribute_city_lift
from lift_lab.analysis.anomalies import WaveResult, detect_anomalies, group_into_waves
from lift_lab.analysis.geolift import GeoLiftAnalysisResult, estimate_city_geolift
from lift_lab.analysis.lift import LiftResult, estimate_lift, filter_strong_controls
from lift_lab.analysis.series import InsufficientDataError, to_series
from lift_lab.analysis.timing import TimingResult, check_timing
from lift_lab.analysis.verdict import VerdictResult, build_verdict
from lift_lab.db.reader import DatabaseReader
from lift_lab.db.writer import DatabaseWriter, connect
from lift_lab.ports import DailyCityInputRow, DailyStreamRow, VideoCityViewRow, VideoSnapshotRow


@dataclass(frozen=True)
class AnalysisResult:
    lift: LiftResult
    waves: list[WaveResult]
    timings: dict[date, TimingResult]  # wave day -> result; a wave with too little data has no entry
    total_views: int
    verdict: VerdictResult
    geolift: GeoLiftAnalysisResult | None = None
    attribution: list[InfluencerLiftShareResult] | None = None


def analyse_campaign(
    campaign_streams: list[DailyStreamRow],
    control_streams: list[list[DailyStreamRow]],
    snapshots: list[VideoSnapshotRow],
    campaign_start: date,
    weak_control_flags: list[bool] | None = None,
    city_rows: list[DailyCityInputRow] | None = None,
    video_city_rows: list[VideoCityViewRow] | None = None,
    influencer_by_video: dict[str, str] | None = None,
) -> AnalysisResult:
    """Pure function (no database): used by seed_demo --dry-run and by run_analysis."""
    song = to_series(campaign_streams)
    raw_controls = [to_series(rows) for rows in control_streams]
    flags = weak_control_flags if weak_control_flags is not None else [False] * len(raw_controls)
    if len(flags) != len(raw_controls):
        raise ValueError("weak_control_flags must match control_streams length")
    active_controls = filter_strong_controls(list(zip(raw_controls, flags)))

    lift = estimate_lift(song, active_controls, campaign_start)
    waves = group_into_waves(detect_anomalies(snapshots))
    views = sum_latest_views(snapshots)
    timings = _check_waves(song, waves, active_controls)
    geolift = (
        estimate_city_geolift(city_rows, campaign_start, control_streams=active_controls)
        if city_rows
        else None
    )
    attribution = _attribute(geolift, video_city_rows, influencer_by_video, campaign_start)
    return AnalysisResult(
        lift, waves, timings, views, build_verdict(views, lift), geolift=geolift, attribution=attribution
    )


def _attribute(
    geolift: GeoLiftAnalysisResult | None,
    video_city_rows: list[VideoCityViewRow] | None,
    influencer_by_video: dict[str, str] | None,
    campaign_start: date,
) -> list[InfluencerLiftShareResult] | None:
    if geolift is None or not video_city_rows or not influencer_by_video:
        return None
    try:
        # Rows from before the start stay in: the lag needs the views of the 2 days before each day.
        return attribute_city_lift(
            geolift.cities, geolift.daily_rows, video_city_rows, influencer_by_video, campaign_start
        )
    except InsufficientDataError:
        return None  # too little to tell influencers apart: show nothing rather than a guess


def sum_latest_views(snapshots: list[VideoSnapshotRow]) -> int:
    latest: dict[str, VideoSnapshotRow] = {}
    for snapshot in snapshots:
        if snapshot.tiktok_video_id not in latest or snapshot.captured_at > latest[snapshot.tiktok_video_id].captured_at:
            latest[snapshot.tiktok_video_id] = snapshot
    return sum(s.views for s in latest.values())


def _check_waves(
    song: pd.Series, waves: list[WaveResult], control_streams: list[pd.Series]
) -> dict[date, TimingResult]:
    timings: dict[date, TimingResult] = {}
    for wave in waves:
        try:
            timings[wave.day] = check_timing(song, wave.day, control_streams=control_streams)
        except InsufficientDataError:
            continue  # a wave at the very end has no "after" yet: leave it unchecked rather than guess
    return timings


def save_waves(
    writer: DatabaseWriter, campaign_id: str, video_ids: dict[str, str], result: AnalysisResult
) -> None:
    for wave in result.waves:
        wave_id = writer.insert_wave(campaign_id, wave.day, wave.size)
        for anomaly in wave.anomalies:
            if anomaly.tiktok_video_id not in video_ids:
                continue
            detected_at = datetime(anomaly.day.year, anomaly.day.month, anomaly.day.day)
            writer.insert_anomaly(video_ids[anomaly.tiktok_video_id], wave_id, detected_at, anomaly.times_above_normal)
        if wave.day in result.timings:
            writer.insert_timing_check(wave_id, result.timings[wave.day])


def save_lift_and_verdict(
    writer: DatabaseWriter,
    campaign_id: str,
    result: AnalysisResult,
    kind: str,
    computed_at: datetime | None = None,
) -> None:
    lift = result.lift
    lift_id = writer.insert_lift_estimate(
        campaign_id,
        lift.extra_streams_per_day,
        lift.low,
        lift.high,
        lift.method,
        computed_at=computed_at,
        positive_share=lift.positive_share,
    )
    writer.insert_verdict(
        campaign_id,
        lift_id,
        kind,
        result.verdict.situation,
        result.verdict.social_size,
        result.verdict.reason,
        computed_at=computed_at,
    )


def save_geolift(
    writer: DatabaseWriter,
    campaign_id: str,
    geolift: GeoLiftAnalysisResult | None,
    computed_at: datetime | None = None,
) -> None:
    if geolift is None:
        return
    writer.clear_city_geolift(campaign_id)
    writer.insert_city_daily_metrics(campaign_id, geolift.daily_rows)
    writer.insert_city_lift_estimates(campaign_id, geolift.cities, computed_at=computed_at)


def save_attribution(
    writer: DatabaseWriter,
    campaign_id: str,
    attribution: list[InfluencerLiftShareResult] | None,
    computed_at: datetime | None = None,
) -> None:
    writer.clear_influencer_lift_shares(campaign_id)
    if attribution:
        writer.insert_influencer_lift_shares(campaign_id, attribution, computed_at=computed_at)


def save_analysis(
    writer: DatabaseWriter,
    campaign_id: str,
    video_ids: dict[str, str],
    result: AnalysisResult,
    kind: str,
    computed_at: datetime | None = None,
) -> None:
    """Write waves, anomalies, timing checks, lift estimate, verdict, and city geo-lift ML."""
    save_waves(writer, campaign_id, video_ids, result)
    save_lift_and_verdict(writer, campaign_id, result, kind, computed_at=computed_at)
    save_geolift(writer, campaign_id, result.geolift, computed_at=computed_at)
    save_attribution(writer, campaign_id, result.attribution, computed_at=computed_at)


def run_campaign_analysis_in_db(
    connection: psycopg.Connection,
    campaign_id: str,
    kind: str = "intermediate",
    cutoff_day: date | None = None,
) -> AnalysisResult:
    reader = DatabaseReader(connection)
    writer = DatabaseWriter(connection)
    inputs = reader.read_campaign_analysis_inputs(campaign_id, cutoff_day=cutoff_day)
    result = analyse_campaign(
        inputs.campaign_streams,
        inputs.control_streams,
        inputs.snapshots,
        inputs.start,
        weak_control_flags=inputs.weak_control_flags,
        city_rows=inputs.city_rows,
        video_city_rows=inputs.video_city_rows,
        influencer_by_video=inputs.influencer_by_video,
    )
    writer.clear_campaign_analysis(campaign_id, kind=kind)
    save_analysis(writer, campaign_id, inputs.video_ids, result, kind)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyse one campaign and store the results in Neon")
    parser.add_argument("--campaign-id", required=True)
    parser.add_argument("--kind", choices=["intermediate", "final"], default="intermediate")
    parser.add_argument("--as-of", type=date.fromisoformat, default=None, help="optional cutoff date (YYYY-MM-DD)")
    args = parser.parse_args()

    with connect() as connection:
        result = run_campaign_analysis_in_db(connection, args.campaign_id, kind=args.kind, cutoff_day=args.as_of)
    lift = result.lift
    print(
        f"Saved {args.kind} analysis for campaign {args.campaign_id}: "
        f"lift={lift.extra_streams_per_day:.0f}/day [{lift.low:.0f}, {lift.high:.0f}] "
        f"(no_clear_effect={lift.no_clear_effect}), waves={len(result.waves)}, "
        f"situation={result.verdict.situation}"
    )


if __name__ == "__main__":
    main()
