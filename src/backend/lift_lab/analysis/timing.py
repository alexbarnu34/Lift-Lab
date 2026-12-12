"""Timing check per wave: did streams follow the social wave, or were they already up before?"""
from __future__ import annotations

from datetime import date
from typing import Literal

import pandas as pd

from lift_lab.analysis.series import InsufficientDataError

TimingResult = Literal["followed", "came_first", "no_change"]


def check_timing(streams: pd.Series, wave_date: date, window: int = 3, threshold: float = 0.05) -> TimingResult:
    """Compare the mean streams of the `window` days after the wave with the `window` days before."""
    # TODO(Job3): compare against the controls (not the raw song) and test significance, not a fixed threshold.
    day = pd.Timestamp(wave_date)
    before = streams[(streams.index >= day - pd.Timedelta(days=window)) & (streams.index < day)]
    after = streams[(streams.index > day) & (streams.index <= day + pd.Timedelta(days=window))]
    if before.empty or after.empty:
        raise InsufficientDataError(f"No streams within {window} days before or after {wave_date}")
    change = after.mean() / before.mean() - 1.0
    if change > threshold:
        return "followed"
    if change < -threshold:
        return "came_first"
    return "no_change"
