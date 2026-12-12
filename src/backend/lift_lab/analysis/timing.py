"""Timing check per wave: did streams follow the social wave, or were they already up before?"""
from __future__ import annotations

from datetime import date
from typing import Literal

import numpy as np
import pandas as pd

from lift_lab.analysis.series import InsufficientDataError, log_gap_series

TimingResult = Literal["followed", "came_first", "no_change"]


def check_timing(
    streams: pd.Series,
    wave_date: date,
    window: int = 3,
    threshold: float = 0.05,
    control_streams: list[pd.Series] | None = None,
) -> TimingResult:
    """Compare streams in the `window` days after the wave vs the `window` days before.

    When `control_streams` are supplied, weekday/market movement shared with control songs is
    removed first via the daily log-gap so a weekend dip or bump does not misclassify the wave.
    """
    day = pd.Timestamp(wave_date)
    if control_streams:
        gap = log_gap_series(streams, control_streams)
        before = gap[(gap.index >= day - pd.Timedelta(days=window)) & (gap.index < day)]
        after = gap[(gap.index > day) & (gap.index <= day + pd.Timedelta(days=window))]
        if before.empty or after.empty:
            raise InsufficientDataError(f"No overlapping streams within {window} days before or after {wave_date}")
        change = float(np.exp(after.mean() - before.mean()) - 1.0)
    else:
        before = streams[(streams.index >= day - pd.Timedelta(days=window)) & (streams.index < day)]
        after = streams[(streams.index > day) & (streams.index <= day + pd.Timedelta(days=window))]
        if before.empty or after.empty:
            raise InsufficientDataError(f"No streams within {window} days before or after {wave_date}")
        change = float(after.mean() / before.mean() - 1.0)

    if change > threshold:
        return "followed"
    if change < -threshold:
        return "came_first"
    return "no_change"
