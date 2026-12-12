"""Entry point: analyse one campaign and write waves, timing checks, lift estimate and verdict.

    python -m lift_lab.jobs.run_analysis --campaign-id ID [--kind final]
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date, datetime

from lift_lab.analysis.anomalies import WaveResult, detect_anomalies, group_into_waves
from lift_lab.analysis.lift import LiftResult, estimate_lift
from lift_lab.analysis.series import InsufficientDataError, to_series
from lift_lab.analysis.timing import TimingResult, check_timing
from lift_lab.analysis.verdict import VerdictResult, build_verdict
from lift_lab.db.writer import DatabaseWriter, connect
from lift_lab.ports import DailyStreamRow, VideoSnapshotRow


@dataclass(frozen=True)
class AnalysisResult:
    lift: LiftResult
    waves: list[WaveResult]
    timings: dict[date, TimingResult]  # wave day -> result; a wave with too little data has no entry
    total_views: int
    verdict: VerdictResult


def analyse_campaign(
    campaign_streams: list[DailyStreamRow],
    control_streams: list[list[DailyStreamRow]],
    snapshots: list[VideoSnapshotRow],
    campaign_start: date,
) -> AnalysisResult:
    """Pure function (no database): used by seed_demo --dry-run and by run_analysis."""
    song = to_series(campaign_streams)
    lift = estimate_lift(song, [to_series(rows) for rows in control_streams], campaign_start)
    waves = group_into_waves(detect_anomalies(snapshots))
    views = sum_latest_views(snapshots)
    return AnalysisResult(lift, waves, _check_waves(song, waves), views, build_verdict(views, lift))


def sum_latest_views(snapshots: list[VideoSnapshotRow]) -> int:
    latest: dict[str, VideoSnapshotRow] = {}
    for snapshot in snapshots:
        if snapshot.tiktok_video_id not in latest or snapshot.captured_at > latest[snapshot.tiktok_video_id].captured_at:
            latest[snapshot.tiktok_video_id] = snapshot
    return sum(s.views for s in latest.values())


def _check_waves(song, waves: list[WaveResult]) -> dict[date, TimingResult]:
    timings: dict[date, TimingResult] = {}
    for wave in waves:
        try:
            timings[wave.day] = check_timing(song, wave.day)
        except InsufficientDataError:
            continue  # a wave at the very end has no "after" yet: leave it unchecked rather than guess
    return timings


def save_analysis(writer: DatabaseWriter, campaign_id: str, video_ids: dict[str, str],
                  result: AnalysisResult, kind: str) -> None:
    """Write waves, anomalies, timing checks, lift estimate and verdict. video_ids: tiktok id -> video row id."""
    for wave in result.waves:
        wave_id = writer.insert_wave(campaign_id, wave.day, wave.size)
        for anomaly in wave.anomalies:
            detected_at = datetime(anomaly.day.year, anomaly.day.month, anomaly.day.day)
            writer.insert_anomaly(video_ids[anomaly.tiktok_video_id], wave_id, detected_at, anomaly.times_above_normal)
        if wave.day in result.timings:
            writer.insert_timing_check(wave_id, result.timings[wave.day])
    lift = result.lift
    lift_id = writer.insert_lift_estimate(campaign_id, lift.extra_streams_per_day, lift.low, lift.high, lift.method)
    writer.insert_verdict(campaign_id, lift_id, kind, result.verdict.situation,
                          result.verdict.social_size, result.verdict.reason)


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyse one campaign and store the results")
    parser.add_argument("--campaign-id", required=True)
    parser.add_argument("--kind", choices=["intermediate", "final"], default="intermediate")
    args = parser.parse_args()
    # TODO(Job3): read the campaign start, the song's and control songs' daily_stream rows (window start..end)
    # and the campaign's video_snapshot rows from the database, build the port rows, then call
    # analyse_campaign(...) and save_analysis(DatabaseWriter(connect()), ...). Adapters are chosen here only
    # when importing fresh data (import_* jobs); this job reads what is stored.
    raise NotImplementedError(f"TODO(Job3): database read side for campaign {args.campaign_id} ({args.kind})")


if __name__ == "__main__":
    main()
