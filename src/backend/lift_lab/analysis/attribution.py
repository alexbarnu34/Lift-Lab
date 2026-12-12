"""City x Day influencer attribution (MVP-17): whose views were there, the days a city's streams rose.

The reasoning a marketer would do by hand: Cluj rose and both Ana and Bogdan were seen there, so Cluj
splits between them. Timisoara also rose, and almost only Ana was seen there; Constanta saw mostly
Bogdan and did not rise. Across all cities that points to Ana.

Formally, on every City x Day of the campaign: the city's extra streams that day (real streams minus the
Geo-Lift ML counterfactual) are credited to the influencers in proportion to their views in that city over
the 0-2 days before (the same lag the Geo-Lift model uses). A city that did not rise gives nobody credit,
however many views it had. An influencer's share is their credit over all City x Days.

Working per day rather than on campaign totals uses timing as well as place: ~20 days x 10 cities instead
of 10 city totals, so the ranges narrow. The range comes from a bootstrap over campaign days (whole days,
all cities together, so a day that was good everywhere is not counted as many independent facts). The
same resamples give a lead probability (how often each influencer gets the largest share) and a
confidence (how often they land in the same role: led, helped with 10%+, or little). R^2 says how much
of the day-to-day ups and downs in city streams follow the influencers' views at all.

This reports a share of the city lift with a range, never a stream count per clip or per person.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np

from lift_lab.analysis.geolift import CityDailyEstimate, CityLiftSummaryResult
from lift_lab.analysis.series import InsufficientDataError
from lift_lab.ports.sources import DataSource, VideoCityViewRow

ATTRIBUTION_METHOD = "lagged_view_share_city_day"
_LAG_WEIGHTS = (0.25, 0.45, 0.30)  # views today, 1 day before, 2 days before (as in geolift.py)
_MIN_DAYS = 3
_HELPED_SHARE = 0.10  # below this an influencer explains little of the city lift


@dataclass(frozen=True)
class InfluencerLiftShareResult:
    influencer_id: str
    lift_share: float              # 0..1 of the credited city lift
    low: float
    high: float
    lead_probability: float        # 0..1 of bootstrap resamples where this influencer gets the most
    confidence: float              # 0..1 of resamples that put this influencer in the same role (led / helped / little)
    city_lift_explained: float     # 0..1 R^2 of city-day lift on lagged views (same for every influencer of a campaign)
    converting_views_share: float  # 0..1 of this influencer's views seen in converting cities
    total_views: int
    method: str
    source: DataSource


def attribute_city_lift(
    cities: list[CityLiftSummaryResult],
    daily_rows: list[CityDailyEstimate],
    video_city_rows: list[VideoCityViewRow],
    influencer_by_video: dict[str, str],
    campaign_start: date,
    n_boot: int = 1000,
    seed: int = 42,
) -> list[InfluencerLiftShareResult]:
    """Credit each City x Day's extra streams to the influencers whose views were there just before."""
    known_cities = {c.city for c in cities}
    views = _daily_views(video_city_rows, influencer_by_video, known_cities)
    influencer_ids = sorted({i for i, _, _ in views})
    if not influencer_ids:
        raise InsufficientDataError("No per-city video views for any influencer of this campaign")

    days, credit, explained = _credit_by_day(daily_rows, views, influencer_ids, campaign_start, known_cities)
    if len(days) < _MIN_DAYS:
        raise InsufficientDataError("Need at least 3 campaign days with views to split the city lift")

    point = _shares(credit.sum(axis=0))
    if point is None:
        raise InsufficientDataError("No city lift for the influencers' views to explain")
    low, high, lead, same_role = _bootstrap(credit, point, n_boot, seed)

    converting = {c.city for c in cities if c.is_converting}
    totals, in_converting = _view_totals(video_city_rows, influencer_by_video, campaign_start, converting)
    source = _dominant_source(video_city_rows)
    results = [
        InfluencerLiftShareResult(
            influencer_id=influencer_id,
            lift_share=round(float(point[col]), 4),
            low=round(float(min(low[col], point[col])), 4),
            high=round(float(max(high[col], point[col])), 4),
            lead_probability=round(float(lead[col]), 4),
            confidence=round(float(same_role[col]), 4),
            city_lift_explained=round(explained, 4),
            converting_views_share=round(in_converting[influencer_id] / totals[influencer_id], 4) if totals[influencer_id] else 0.0,
            total_views=int(totals[influencer_id]),
            method=ATTRIBUTION_METHOD,
            source=source,
        )
        for col, influencer_id in enumerate(influencer_ids)
    ]
    return sorted(results, key=lambda r: r.lift_share, reverse=True)


def _daily_views(
    rows: list[VideoCityViewRow], influencer_by_video: dict[str, str], known_cities: set[str]
) -> dict[tuple[str, str, date], int]:
    """(influencer, city, day) -> views; videos of other campaigns and cities outside the panel are dropped."""
    views: dict[tuple[str, str, date], int] = defaultdict(int)
    for row in rows:
        influencer_id = influencer_by_video.get(row.tiktok_video_id)
        if influencer_id is not None and row.city in known_cities:
            views[(influencer_id, row.city, row.day)] += row.views
    return views


def _lagged(views: dict[tuple[str, str, date], int], influencer_id: str, city: str, day: date) -> float:
    return sum(w * views.get((influencer_id, city, day - timedelta(days=lag)), 0) for lag, w in enumerate(_LAG_WEIGHTS))


def _credit_by_day(
    daily_rows: list[CityDailyEstimate],
    views: dict[tuple[str, str, date], int],
    influencer_ids: list[str],
    campaign_start: date,
    known_cities: set[str],
) -> tuple[list[date], np.ndarray, float]:
    """Per campaign day, the extra streams credited to each influencer (summed over cities), plus R^2."""
    by_day: dict[date, np.ndarray] = defaultdict(lambda: np.zeros(len(influencer_ids)))
    excess_by_city: dict[str, list[tuple[float, float]]] = defaultdict(list)  # city -> (lagged views, excess)
    for row in daily_rows:
        if row.day < campaign_start or row.city not in known_cities:
            continue
        excess = float(row.spotify_streams) - float(row.counterfactual_streams)
        lagged = np.array([_lagged(views, i, row.city, row.day) for i in influencer_ids])
        total = float(lagged.sum())
        excess_by_city[row.city].append((total, excess))
        if total > 0:
            by_day[row.day] += excess * lagged / total  # no views before that day: no one is credited
    days = sorted(by_day)
    credit = np.vstack([by_day[d] for d in days]) if days else np.zeros((0, len(influencer_ids)))
    return days, credit, _explained_share(excess_by_city)


def _explained_share(excess_by_city: dict[str, list[tuple[float, float]]]) -> float:
    """R^2 of city-day extra streams on lagged views, one slope per city (cities convert differently)."""
    residual = 0.0
    every_excess: list[float] = []
    for pairs in excess_by_city.values():
        x = np.array([p[0] for p in pairs])
        y = np.array([p[1] for p in pairs])
        every_excess.extend(y.tolist())
        slope = float(x @ y / (x @ x)) if float(x @ x) > 0 else 0.0
        residual += float(((y - slope * x) ** 2).sum())
    values = np.array(every_excess)
    total = float(((values - values.mean()) ** 2).sum()) if len(values) else 0.0
    return max(0.0, 1.0 - residual / total) if total > 0 else 0.0


def _shares(credit: np.ndarray) -> np.ndarray | None:
    # A negative sum is noise around zero, not negative influence: it counts as no credit.
    positive = np.clip(credit, 0.0, None)
    total = float(positive.sum())
    return positive / total if total > 0 else None


def _roles(shares: np.ndarray) -> np.ndarray:
    """2 = led (largest share), 1 = helped (10%+), 0 = little."""
    roles = np.where(shares >= _HELPED_SHARE, 1, 0)
    roles[int(np.argmax(shares))] = 2
    return roles


def _bootstrap(
    credit: np.ndarray, point: np.ndarray, n_boot: int, seed: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n_days = credit.shape[0]
    draws = []
    for _ in range(n_boot):
        shares = _shares(credit[rng.integers(0, n_days, size=n_days)].sum(axis=0))
        if shares is not None:
            draws.append(shares)
    if not draws:
        raise InsufficientDataError("The city lift is too uncertain to split between influencers")
    stacked = np.vstack(draws)
    leads = (stacked.argmax(axis=1)[:, None] == np.arange(stacked.shape[1])).mean(axis=0)
    same_role = (np.vstack([_roles(d) for d in stacked]) == _roles(point)).mean(axis=0)
    return np.percentile(stacked, 2.5, axis=0), np.percentile(stacked, 97.5, axis=0), leads, same_role


def _view_totals(
    rows: list[VideoCityViewRow], influencer_by_video: dict[str, str], campaign_start: date, converting: set[str]
) -> tuple[dict[str, int], dict[str, int]]:
    totals: dict[str, int] = defaultdict(int)
    in_converting: dict[str, int] = defaultdict(int)
    for row in rows:
        influencer_id = influencer_by_video.get(row.tiktok_video_id)
        if influencer_id is None or row.day < campaign_start:
            continue
        totals[influencer_id] += row.views
        if row.city in converting:
            in_converting[influencer_id] += row.views
    return totals, in_converting


def _dominant_source(rows: list[VideoCityViewRow]) -> DataSource:
    counts: dict[DataSource, int] = defaultdict(int)
    for row in rows:
        counts[row.source] += 1
    return max(counts, key=lambda s: counts[s])
