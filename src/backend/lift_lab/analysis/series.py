"""Turn port rows into pandas series. Missing days stay missing: nothing is filled."""
from __future__ import annotations

from typing import Iterable

import pandas as pd

from lift_lab.ports import DailyStreamRow


class InsufficientDataError(ValueError):
    """Not enough days to say anything honest."""


def to_series(rows: Iterable[DailyStreamRow]) -> pd.Series:
    values = {pd.Timestamp(row.day): float(row.streams) for row in rows}
    if not values:
        raise InsufficientDataError("No stream rows given")
    return pd.Series(values).sort_index()
