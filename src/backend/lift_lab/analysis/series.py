"""Turn port rows into pandas series. Missing days stay missing: nothing is filled (DR-05)."""
from __future__ import annotations

from typing import Iterable

import numpy as np
import pandas as pd

from lift_lab.ports.sources import DailySoundUsageRow, DailyStreamRow, Platform


class InsufficientDataError(ValueError):
    """Not enough days to say anything honest."""


def to_series(rows: Iterable[DailyStreamRow]) -> pd.Series:
    values: dict[pd.Timestamp, float] = {}
    for row in rows:
        if row.streams <= 0:
            raise ValueError("Streams must be positive; a day off the chart is an omitted row, never zero")
        values[pd.Timestamp(row.day)] = float(row.streams)
    if not values:
        raise InsufficientDataError("No stream rows given")
    return pd.Series(values, dtype=float).sort_index()


def sound_creates_to_series(rows: Iterable[DailySoundUsageRow], platform: Platform = "tiktok") -> pd.Series:
    values = {pd.Timestamp(row.day): float(row.creates) for row in rows if row.platform == platform}
    if not values:
        raise InsufficientDataError(f"No sound usage rows for platform {platform!r}")
    return pd.Series(values, dtype=float).sort_index()


def log_gap_series(campaign_streams: pd.Series, control_streams: list[pd.Series]) -> pd.Series:
    """Log streams of the campaign song minus the mean log streams of the controls, per day.

    Controls absorb market-wide shocks (weekday/weekend pattern, holidays). Days where the campaign
    song or every control song is off the chart stay missing and are dropped, never filled.
    """
    if not control_streams:
        raise InsufficientDataError("At least one control song is needed")
    for series in [campaign_streams, *control_streams]:
        if series.empty:
            raise InsufficientDataError("Stream series cannot be empty")
        if (series <= 0).any():
            raise ValueError("Streams must be positive to take logs; a missing day is a missing row, not zero")
    control_mean = pd.concat([np.log(series) for series in control_streams], axis=1).mean(axis=1)
    gap = (np.log(campaign_streams) - control_mean).dropna()
    if gap.empty:
        raise InsufficientDataError("No overlapping charted days between campaign song and control songs")
    return gap
