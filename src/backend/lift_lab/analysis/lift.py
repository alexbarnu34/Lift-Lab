"""Campaign lift: difference-in-differences on log daily streams, finite-sample-corrected bootstrap range."""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd

from lift_lab.analysis.series import InsufficientDataError, log_gap_series, sound_creates_to_series
from lift_lab.ports.sources import DailySoundUsageRow

METHOD = "did_log_bootstrap"
MIN_DAYS_PER_PERIOD = 3
RECOMMENDED_PRE_DAYS = 7


@dataclass(frozen=True)
class LiftResult:
    extra_streams_per_day: float
    low: float
    high: float
    no_clear_effect: bool  # true when the range includes 0
    method: str = METHOD
    short_pre_period: bool = False  # US-01: fewer than 7 charted days before campaign start
    positive_share: float | None = None  # 0..1 of bootstrap resamples with more streams than without the campaign


def estimate_lift(
    campaign_streams: pd.Series,
    control_streams: list[pd.Series],
    campaign_start: date,
    n_boot: int = 1000,
    seed: int = 0,
) -> LiftResult:
    """Extra streams per day caused by the campaign, with a 95% bootstrap range (1,000 resamples).

    Series are indexed by day. Days missing in a series are dropped, never filled.
    """
    start = pd.Timestamp(campaign_start)
    gap = log_gap_series(campaign_streams, control_streams)
    before = gap[gap.index < start].to_numpy(dtype=float)
    after = gap[gap.index >= start].to_numpy(dtype=float)
    for period_name, values in (("before", before), ("after", after)):
        if len(values) < MIN_DAYS_PER_PERIOD:
            raise InsufficientDataError(f"Need {MIN_DAYS_PER_PERIOD}+ days {period_name} the start, got {len(values)}")

    pre_streams = campaign_streams[campaign_streams.index < start].to_numpy(dtype=float)
    baseline = float(pre_streams.mean())
    raw_point = _to_extra_streams(float(after.mean() - before.mean()), baseline)

    rng = np.random.default_rng(seed)
    boot_after_means = _resample_means(after, n_boot, rng)
    boot_before_means = _resample_means(before, n_boot, rng)
    boot_baseline_means = _resample_means(pre_streams, n_boot, rng)
    boots = (np.exp(boot_after_means - boot_before_means) - 1.0) * boot_baseline_means

    raw_low, raw_high = (float(x) for x in np.percentile(boots, [2.5, 97.5]))
    no_clear_effect = bool(raw_low <= 0.0 <= raw_high)
    point, low, high = _round_range(raw_point, raw_low, raw_high)
    return LiftResult(
        extra_streams_per_day=point,
        low=low,
        high=high,
        no_clear_effect=no_clear_effect,
        method=METHOD,
        short_pre_period=len(before) < RECOMMENDED_PRE_DAYS,
        positive_share=round(float((boots > 0).mean()), 4),
    )


def detect_weak_control(
    control_usage: list[DailySoundUsageRow],
    campaign_start: date,
    campaign_end: date,
    spike_ratio: float = 2.5,
) -> bool:
    """Flag a control song that had its own TikTok spike during the campaign window (US-02)."""
    try:
        creates = sound_creates_to_series(control_usage, platform="tiktok")
    except InsufficientDataError:
        return False
    start_ts, end_ts = pd.Timestamp(campaign_start), pd.Timestamp(campaign_end)
    before = creates[creates.index < start_ts]
    during = creates[(creates.index >= start_ts) & (creates.index <= end_ts)]
    if len(before) < MIN_DAYS_PER_PERIOD or during.empty:
        return False
    baseline_median = float(before.median())
    if baseline_median <= 0:
        return False
    return float(during.quantile(0.90)) >= spike_ratio * baseline_median


def filter_strong_controls(controls: list[tuple[pd.Series, bool]]) -> list[pd.Series]:
    """Exclude controls flagged is_weak, falling back to all controls if every candidate is weak."""
    if not controls:
        raise InsufficientDataError("At least one control song is needed")
    strong = [series for series, is_weak in controls if not is_weak]
    return strong if strong else [series for series, _ in controls]


def _resample_means(values: np.ndarray, n_boot: int, rng: np.random.Generator) -> np.ndarray:
    """Vectorized day bootstrap with sqrt(n / (n - 1)) small-sample variance correction."""
    n = len(values)
    samples = rng.choice(values, size=(n_boot, n), replace=True)
    raw_means = samples.mean(axis=1)
    sample_mean = float(values.mean())
    dof_scale = math.sqrt(n / (n - 1)) if n > 1 else 1.0
    return sample_mean + (raw_means - sample_mean) * dof_scale


def _to_extra_streams(log_difference: float, baseline: float) -> float:
    return float((np.exp(log_difference) - 1.0) * baseline)


def _round_range(raw_point: float, raw_low: float, raw_high: float) -> tuple[float, float, float]:
    """Round stream counts cleanly for UI/chatbot display without ever flipping the sign of bounds."""
    point = float(round(raw_point))
    low = _conservative_floor(raw_low)
    high = _conservative_ceil(raw_high)
    return point, low, high


def _conservative_floor(value: float) -> float:
    if 0.0 < value < 1.0:
        return round(value, 2)
    return float(math.floor(value))


def _conservative_ceil(value: float) -> float:
    if -1.0 < value < 0.0:
        return round(value, 2)
    return float(math.ceil(value))
