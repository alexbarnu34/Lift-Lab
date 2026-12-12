"""Campaign lift: difference-in-differences on log daily streams, bootstrap range."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd

from lift_lab.analysis.series import InsufficientDataError

METHOD = "did_log_bootstrap"
MIN_DAYS_PER_PERIOD = 3


@dataclass(frozen=True)
class LiftResult:
    extra_streams_per_day: float
    low: float
    high: float
    no_clear_effect: bool  # true when the range includes 0
    method: str = METHOD


def estimate_lift(
    campaign_streams: pd.Series,
    control_streams: list[pd.Series],
    campaign_start: date,
    n_boot: int = 1000,
    seed: int = 0,
) -> LiftResult:
    """Extra streams per day caused by the campaign, with a 95% bootstrap range.

    Series are indexed by day. Days missing in a series are dropped, never filled.
    """
    # TODO(Job3): trends (parallel-trend check), weak-control weighting, block bootstrap for autocorrelation,
    # and uncertainty of the pre-period mean.
    start = pd.Timestamp(campaign_start)
    gap = _log_gap(campaign_streams, control_streams)
    before = gap[gap.index < start].to_numpy()
    after = gap[gap.index >= start].to_numpy()
    for name, values in (("before", before), ("after", after)):
        if len(values) < MIN_DAYS_PER_PERIOD:
            raise InsufficientDataError(f"Need {MIN_DAYS_PER_PERIOD}+ days {name} the start, got {len(values)}")
    baseline = campaign_streams[campaign_streams.index < start].mean()

    point = _to_extra_streams(after.mean() - before.mean(), baseline)
    rng = np.random.default_rng(seed)
    boots = [
        _to_extra_streams(
            rng.choice(after, len(after)).mean() - rng.choice(before, len(before)).mean(), baseline
        )
        for _ in range(n_boot)
    ]
    low, high = (float(x) for x in np.percentile(boots, [2.5, 97.5]))
    return LiftResult(float(point), low, high, no_clear_effect=low <= 0 <= high)


def _log_gap(campaign_streams: pd.Series, control_streams: list[pd.Series]) -> pd.Series:
    """Log streams of the campaign song minus the mean log streams of the controls, per day.

    The controls absorb what hits all songs at once (weekday pattern, holidays).
    """
    if not control_streams:
        raise InsufficientDataError("At least one control song is needed")
    for series in [campaign_streams, *control_streams]:
        if (series <= 0).any():
            raise ValueError("Streams must be positive to take logs; a missing day is a missing row, not zero")
    control_mean = pd.concat([np.log(s) for s in control_streams], axis=1).mean(axis=1)
    return (np.log(campaign_streams) - control_mean).dropna()


def _to_extra_streams(log_difference: float, baseline: float) -> float:
    return float((np.exp(log_difference) - 1.0) * baseline)
