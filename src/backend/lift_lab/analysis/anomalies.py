"""Per-video anomalies, grouped into song-level waves. Never carries a stream number (DR-01)."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

import pandas as pd

from lift_lab.ports import VideoSnapshotRow


@dataclass(frozen=True)
class AnomalyResult:
    tiktok_video_id: str
    day: date
    times_above_normal: float


@dataclass(frozen=True)
class WaveResult:
    day: date  # first day of the wave
    size: float  # number of anomalies in the wave
    anomalies: list[AnomalyResult] = field(default_factory=list)


def detect_anomalies(
    snapshots: list[VideoSnapshotRow], k: float = 3.0, history_days: int = 5, min_history: int = 3
) -> list[AnomalyResult]:
    """Flag days where a video's view growth is more than k times its recent median growth."""
    by_video: dict[str, list[VideoSnapshotRow]] = defaultdict(list)
    for snapshot in snapshots:
        by_video[snapshot.tiktok_video_id].append(snapshot)
    found: list[AnomalyResult] = []
    for video_id, video_snapshots in by_video.items():
        found.extend(_anomalies_of(video_id, video_snapshots, k, history_days, min_history))
    return sorted(found, key=lambda a: (a.day, a.tiktok_video_id))


def _anomalies_of(video_id, video_snapshots, k, history_days, min_history) -> list[AnomalyResult]:
    # TODO(Job3): growth is assumed per daily snapshot; divide by the gap when snapshots are not daily,
    # and consider a robust scale (MAD) instead of the median alone.
    ordered = sorted(video_snapshots, key=lambda s: s.captured_at)
    views = pd.Series([s.views for s in ordered], index=[s.captured_at for s in ordered], dtype=float)
    growth = views.diff().dropna()
    normal = growth.shift(1).rolling(history_days, min_periods=min_history).median()
    ratio = (growth / normal).where(normal > 0)
    flagged = ratio[ratio > k]
    return [AnomalyResult(video_id, ts.date(), float(value)) for ts, value in flagged.items()]


def group_into_waves(anomalies: list[AnomalyResult], window_days: int = 2) -> list[WaveResult]:
    """Anomalies on the same 1-2 days (any video of the campaign) form one song-level wave."""
    # TODO(Job3): decide how a wave weighs strong vs weak anomalies; size is a plain count for now.
    waves: list[WaveResult] = []
    group: list[AnomalyResult] = []
    for anomaly in sorted(anomalies, key=lambda a: a.day):
        if group and (anomaly.day - group[0].day).days >= window_days:
            waves.append(_close_wave(group))
            group = []
        group.append(anomaly)
    if group:
        waves.append(_close_wave(group))
    return waves


def _close_wave(group: list[AnomalyResult]) -> WaveResult:
    return WaveResult(day=group[0].day, size=float(len(group)), anomalies=list(group))
