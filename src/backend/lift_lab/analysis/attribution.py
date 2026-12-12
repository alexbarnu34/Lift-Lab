"""Cross-city influencer attribution (MVP-17): whose city reach lines up with where the city lift happened.

The reasoning a marketer would do by hand: Cluj rose and both Ana and Bogdan were seen there, so Cluj
alone cannot tell them apart. Timisoara also rose, and only Ana was seen there; Constanta saw mostly
Bogdan and did not rise. Across all cities at once that points to Ana.

Formally: each city's extra streams a day (from the Geo-Lift ML) is explained as a non-negative mix of
each influencer's views in that city (NNLS, one rate per influencer). An influencer's share is the part
of the explained lift their views account for. The range comes from a bootstrap over cities, with each
city's lift drawn inside its own 95% range, so a share resting on one or two cities shows a wide range.
The same resamples give a lead probability (how often each influencer explains the largest share) and a
confidence (how often they land in the same role: led the lift, helped with 10%+ of it, or little). R^2 says how much of the differences in city lift
the influencers' reach explains at all: a low value means the lift came from somewhere else too.

This reports a share of the city lift with a range, never a stream count per clip or per person.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from scipy.optimize import nnls

from lift_lab.analysis.geolift import CityLiftSummaryResult
from lift_lab.analysis.series import InsufficientDataError
from lift_lab.ports.sources import DataSource, VideoCityViewRow

ATTRIBUTION_METHOD = "nnls_cross_city_attribution"
_MIN_CITIES = 3
_Z_95 = 1.96
_HELPED_SHARE = 0.10  # below this an influencer explains little of the city lift


@dataclass(frozen=True)
class InfluencerLiftShareResult:
    influencer_id: str
    lift_share: float              # 0..1 of the explained city lift
    low: float
    high: float
    lead_probability: float        # 0..1 of bootstrap resamples where this influencer explains the most
    confidence: float              # 0..1 of resamples that put this influencer in the same role (led / helped / little)
    city_lift_explained: float     # 0..1 R^2 of the fit across cities (same for every influencer of a campaign)
    converting_views_share: float  # 0..1 of this influencer's views seen in converting cities
    total_views: int
    method: str
    source: DataSource


def attribute_city_lift(
    cities: list[CityLiftSummaryResult],
    video_city_rows: list[VideoCityViewRow],
    influencer_by_video: dict[str, str],
    n_boot: int = 500,
    seed: int = 42,
) -> list[InfluencerLiftShareResult]:
    """Split the campaign's city lift between influencers by how well their city reach matches it."""
    city_names = [c.city for c in cities]
    views = _views_matrix(city_names, video_city_rows, influencer_by_video)
    influencer_ids = sorted(views)
    if not influencer_ids:
        raise InsufficientDataError("No per-city video views for any influencer of this campaign")
    if len(city_names) < _MIN_CITIES:
        raise InsufficientDataError("Need at least 3 cities to tell influencers apart")

    matrix = np.array([[views[i][city] for i in influencer_ids] for city in city_names], dtype=float)
    lift = np.array([max(0.0, c.extra_streams_per_day) for c in cities], dtype=float)
    spread = np.array([max(0.0, (c.high - c.low) / (2 * _Z_95)) for c in cities], dtype=float)

    point = _shares(matrix, lift)
    if point is None:
        raise InsufficientDataError("No city lift for the influencers' views to explain")
    low, high, lead, same_role = _bootstrap_range(matrix, lift, spread, point, n_boot, seed)
    explained = _explained_share(matrix, lift)

    converting = np.array([c.is_converting for c in cities])
    source = _dominant_source(video_city_rows)
    results = []
    for col, influencer_id in enumerate(influencer_ids):
        total = float(matrix[:, col].sum())
        results.append(
            InfluencerLiftShareResult(
                influencer_id=influencer_id,
                lift_share=round(float(point[col]), 4),
                low=round(float(min(low[col], point[col])), 4),
                high=round(float(max(high[col], point[col])), 4),
                lead_probability=round(float(lead[col]), 4),
                confidence=round(float(same_role[col]), 4),
                city_lift_explained=round(explained, 4),
                converting_views_share=round(float(matrix[converting, col].sum()) / total, 4) if total else 0.0,
                total_views=int(total),
                method=ATTRIBUTION_METHOD,
                source=source,
            )
        )
    return sorted(results, key=lambda r: r.lift_share, reverse=True)


def _views_matrix(
    city_names: list[str], rows: list[VideoCityViewRow], influencer_by_video: dict[str, str]
) -> dict[str, dict[str, int]]:
    known = set(city_names)
    totals: dict[str, dict[str, int]] = defaultdict(lambda: {city: 0 for city in city_names})
    for row in rows:
        influencer_id = influencer_by_video.get(row.tiktok_video_id)
        if influencer_id is None or row.city not in known:
            continue  # a video of another campaign or a city outside the panel says nothing here
        totals[influencer_id][row.city] += row.views
    return {i: cities for i, cities in totals.items() if sum(cities.values()) > 0}


def _explained_share(matrix: np.ndarray, lift: np.ndarray) -> float:
    rates, _ = nnls(matrix / 1_000.0, lift)
    fitted = (matrix / 1_000.0) @ rates
    total = float(((lift - lift.mean()) ** 2).sum())
    if total == 0:
        return 0.0
    return max(0.0, 1.0 - float(((lift - fitted) ** 2).sum()) / total)


def _roles(shares: np.ndarray) -> np.ndarray:
    """2 = led (largest share), 1 = helped (10%+), 0 = little."""
    roles = np.where(shares >= _HELPED_SHARE, 1, 0)
    roles[int(np.argmax(shares))] = 2
    return roles


def _shares(matrix: np.ndarray, lift: np.ndarray) -> np.ndarray | None:
    # Views per 1k keeps NNLS well scaled; it changes the rates, not the shares.
    rates, _ = nnls(matrix / 1_000.0, lift)
    contributions = rates * (matrix / 1_000.0).sum(axis=0)
    total = float(contributions.sum())
    return contributions / total if total > 0 else None


def _bootstrap_range(
    matrix: np.ndarray, lift: np.ndarray, spread: np.ndarray, point: np.ndarray, n_boot: int, seed: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n_cities = len(lift)
    draws = []
    for _ in range(n_boot):
        picked = rng.integers(0, n_cities, size=n_cities)
        drawn_lift = np.clip(lift[picked] + spread[picked] * rng.standard_normal(n_cities), 0.0, None)
        shares = _shares(matrix[picked], drawn_lift)
        if shares is not None:
            draws.append(shares)
    if not draws:
        raise InsufficientDataError("The city lift is too uncertain to split between influencers")
    stacked = np.vstack(draws)
    leads = (stacked.argmax(axis=1)[:, None] == np.arange(stacked.shape[1])).mean(axis=0)
    same_role = (np.vstack([_roles(d) for d in stacked]) == _roles(point)).mean(axis=0)
    return np.percentile(stacked, 2.5, axis=0), np.percentile(stacked, 97.5, axis=0), leads, same_role


def _dominant_source(rows: list[VideoCityViewRow]) -> DataSource:
    counts: dict[DataSource, int] = defaultdict(int)
    for row in rows:
        counts[row.source] += 1
    return max(counts, key=lambda s: counts[s])
