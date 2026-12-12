"""Per-video anomalies, grouped into song-level waves. Never carries a stream number (DR-01)."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

import numpy as np
import pandas as pd

from lift_lab.ports import VideoSnapshotRow

_SECONDS_PER_DAY = 86_400.0
_MAD_TO_SIGMA = 1.4826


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
    snapshots: list[VideoSnapshotRow], k: float = 3.0, history_days: int = 5, min_history: int = 2
) -> list[AnomalyResult]:
    """Flag days where a video's daily view growth rate exceeds k times its recent robust baseline."""
    by_video: dict[str, list[VideoSnapshotRow]] = defaultdict(list)
    for snapshot in snapshots:
        by_video[snapshot.tiktok_video_id].append(snapshot)
    found: list[AnomalyResult] = []
    for video_id, video_snapshots in by_video.items():
        found.extend(_anomalies_of(video_id, video_snapshots, k, history_days, min_history))
    return sorted(found, key=lambda a: (a.day, a.tiktok_video_id))


def _anomalies_of(
    video_id: str, video_snapshots: list[VideoSnapshotRow], k: float, history_days: int, min_history: int
) -> list[AnomalyResult]:
    daily_rates = _daily_growth_rates(video_snapshots)
    if len(daily_rates) <= min_history:
        return []

    prior = daily_rates.shift(1)
    baseline_median = prior.rolling(history_days, min_periods=min_history).median()
    baseline_mad = prior.rolling(history_days, min_periods=min_history).apply(_mad, raw=True)

    ratio = (daily_rates / baseline_median).where(baseline_median > 0)
    dispersion_floor = baseline_median + k * _MAD_TO_SIGMA * baseline_mad.fillna(0.0)
    flagged = ratio[(ratio > k) & (daily_rates > dispersion_floor)]

    # Collapse sub-daily snapshots on the same calendar day to the strongest ratio for that video and day.
    peak_by_day: dict[date, float] = {}
    for ts, value in flagged.items():
        day = ts.date()
        rounded = round(float(value), 2)
        if day not in peak_by_day or rounded > peak_by_day[day]:
            peak_by_day[day] = rounded
    return [AnomalyResult(video_id, day, mult) for day, mult in sorted(peak_by_day.items())]


def _daily_growth_rates(video_snapshots: list[VideoSnapshotRow]) -> pd.Series:
    """Normalize lifetime view differences by the elapsed days between consecutive snapshots."""
    ordered = sorted(video_snapshots, key=lambda s: s.captured_at)
    rates: dict[pd.Timestamp, float] = {}
    for previous, current in zip(ordered, ordered[1:]):
        elapsed_days = (current.captured_at - previous.captured_at).total_seconds() / _SECONDS_PER_DAY
        if elapsed_days <= 0:
            continue
        delta_views = max(0.0, float(current.views - previous.views))
        rates[pd.Timestamp(current.captured_at)] = delta_views / elapsed_days
    return pd.Series(rates, dtype=float).sort_index()


def _mad(values: np.ndarray) -> float:
    median = float(np.median(values))
    return float(np.median(np.abs(values - median)))


def group_into_waves(anomalies: list[AnomalyResult], window_days: int = 2) -> list[WaveResult]:
    """Anomalies on the same 1-2 days (any video of the campaign) form one song-level wave."""
    waves: list[WaveResult] = []
    group: list[AnomalyResult] = []
    for anomaly in sorted(anomalies, key=lambda a: (a.day, a.tiktok_video_id)):
        if group and (anomaly.day - group[0].day).days >= window_days:
            waves.append(_close_wave(group))
            group = []
        group.append(anomaly)
    if group:
        waves.append(_close_wave(group))
    return waves


def _close_wave(group: list[AnomalyResult]) -> WaveResult:
    return WaveResult(day=group[0].day, size=float(len(group)), anomalies=list(group))
