"""Verdict boxes: social size, and the recommendation (one of four situations)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from lift_lab.analysis.lift import LiftResult

Situation = Literal["boost", "stop_change", "scale", "cut"]

# HACKATHON SHORTCUT: fixed threshold for "big social"; proper fix is a size relative to the song's market (Job3).
BIG_SOCIAL_VIEWS = 100_000

_REASONS: dict[str, str] = {
    "scale": "The videos reached many people and streams rose beyond doubt: put more budget into this.",
    "boost": "Streams rose but the videos reached few people: more reach should raise the lift.",
    "stop_change": "The videos reached many people but streams did not clearly rise: change the song, hook or audience.",
    "cut": "Small reach and no clear rise in streams: stop spending on this campaign early.",
}


@dataclass(frozen=True)
class VerdictResult:
    situation: Situation
    social_size: str
    reason: str


def classify_situation(social_is_big: bool, lift: LiftResult) -> Situation:
    converting = lift.low > 0  # the whole range is above zero
    if converting:
        return "scale" if social_is_big else "boost"
    return "stop_change" if social_is_big else "cut"


def build_verdict(total_views: int, lift: LiftResult, big_views: int = BIG_SOCIAL_VIEWS) -> VerdictResult:
    situation = classify_situation(total_views >= big_views, lift)
    size = "big" if total_views >= big_views else "small"
    social_size = f"The campaign videos have {total_views:,} views in total: a {size} social reach."
    return VerdictResult(situation, social_size, _REASONS[situation])
