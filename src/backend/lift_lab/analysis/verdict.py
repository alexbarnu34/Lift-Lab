"""Verdict boxes: social size, and the recommendation (one of four situations)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from lift_lab.analysis.lift import LiftResult

Situation = Literal["boost", "stop_change", "scale", "cut"]

BIG_SOCIAL_VIEWS = 100_000

# US-06: highlight where gut feeling usually misreads the result on `boost` and `stop_change`.
_REASONS: dict[Situation, str] = {
    "scale": "The videos reached many people and streams rose beyond doubt: put more budget into scaling this.",
    "boost": (
        "Streams clearly rose despite modest video reach - this is where gut feeling usually misreads the result, "
        "so boost creator spend to expand reach."
    ),
    "stop_change": (
        "The videos reached many people but streams did not clearly rise - this is where gut feeling usually "
        "misreads big views as success, so stop or change the hook and audience."
    ),
    "cut": "Small reach and no clear rise in streams: cut budget early and move it to a stronger release.",
}


@dataclass(frozen=True)
class VerdictResult:
    situation: Situation
    social_size: str
    reason: str


def social_views_threshold(baseline_daily_streams: float | None = None, duration_days: int = 14) -> int:
    """Scale what counts as 'big social reach' to the song's normal market size when known."""
    if baseline_daily_streams is None or baseline_daily_streams <= 0:
        return BIG_SOCIAL_VIEWS
    return max(50_000, round(baseline_daily_streams * max(7, duration_days) * 0.75))


def classify_situation(social_is_big: bool, lift: LiftResult) -> Situation:
    converting = not lift.no_clear_effect and lift.low > 0
    if converting:
        return "scale" if social_is_big else "boost"
    return "stop_change" if social_is_big else "cut"


def build_verdict(total_views: int, lift: LiftResult, big_views: int = BIG_SOCIAL_VIEWS) -> VerdictResult:
    is_big = total_views >= big_views
    situation = classify_situation(is_big, lift)
    size = "big" if is_big else "small"
    social_size = f"The campaign videos have {total_views:,} views in total: a {size} social reach."
    return VerdictResult(situation, social_size, _REASONS[situation])
