"""City-level Geo-Lift Machine Learning on daily City x Day panel observations (MVP-16).

Combines daily TikTok city view shares & counts with daily city Spotify streams:
1. Local daily anomaly detection per city (median + MAD on daily city TikTok views).
2. Stage-1 Counterfactual ML (scikit-learn GradientBoostingRegressor) trained on pre-campaign
   City x Day observations + control-song market movement to predict each city's daily streams
   without TikTok campaign exposure.
3. Stage-2 Heterogeneous Uplift ML (GradientBoostingRegressor S-learner CATE anchored at zero
   exposure) on 0..2-day lagged TikTok views per city to model nonlinear daily stream lift.
4. Per-city finite-sample day bootstrap (500 resamples) for 95% confidence bounds [low, high].
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor

from lift_lab.analysis.series import InsufficientDataError
from lift_lab.ports.sources import DailyCityInputRow, DataSource

GEOLIFT_METHOD = "gbr_double_ml_city_panel"
_MIN_PRE_DAYS = 5
_MIN_CAMPAIGN_DAYS = 3
_MAD_TO_SIGMA = 1.4826


@dataclass(frozen=True)
class CityDailyEstimate:
    city: str
    country: str
    day: date
    tiktok_views_share: float
    tiktok_views: int
    spotify_streams: int
    counterfactual_streams: float
    predicted_extra_streams: float
    is_anomaly: bool
    source: DataSource


@dataclass(frozen=True)
class CityLiftSummaryResult:
    city: str
    country: str
    tiktok_views_share: float
    total_tiktok_views: int
    extra_streams_per_day: float
    low: float
    high: float
    lift_percent: float
    is_converting: bool
    anomaly_days: int
    method: str
    source: DataSource


@dataclass(frozen=True)
class GeoLiftAnalysisResult:
    method: str
    total_panel_observations: int
    cities: list[CityLiftSummaryResult]
    daily_rows: list[CityDailyEstimate]


def estimate_city_geolift(
    city_rows: list[DailyCityInputRow],
    campaign_start: date,
    control_streams: list[pd.Series] | None = None,
    n_boot: int = 500,
    seed: int = 42,
) -> GeoLiftAnalysisResult:
    """Train the two-stage Gradient Boosting Geo-Lift model on a daily City x Day panel."""
    if not city_rows:
        raise InsufficientDataError("No daily city rows supplied for Geo-Lift ML")

    df = _build_panel_frame(city_rows, control_streams)
    pre_mask = df["day"] < campaign_start
    post_mask = df["day"] >= campaign_start

    n_cities = df["city"].nunique()
    if pre_mask.sum() < n_cities * _MIN_PRE_DAYS:
        raise InsufficientDataError("Need at least 5 pre-campaign days per city to train Counterfactual ML")
    if post_mask.sum() < n_cities * _MIN_CAMPAIGN_DAYS:
        raise InsufficientDataError("Need at least 3 campaign days per city to estimate Geo-Lift")

    # Stage 1: train Counterfactual ML strictly on pre-campaign City x Day rows.
    pre_city_stats = (
        df.loc[pre_mask]
        .groupby("city")["log_streams"]
        .agg(city_log_mean="mean", city_log_std="std")
        .fillna(0.05)
    )
    df = df.join(pre_city_stats, on="city")
    df["city_baseline_streams"] = np.exp(df["city_log_mean"])
    df["centered_log_streams"] = df["log_streams"] - df["city_log_mean"]

    stage1_features = [
        "weekday_sin",
        "weekday_cos",
        "is_weekend",
        "market_log_dev",
        "city_code",
        "city_log_mean",
        "city_log_std",
    ]
    counterfactual_model = GradientBoostingRegressor(
        n_estimators=80,
        max_depth=3,
        learning_rate=0.06,
        min_samples_leaf=4,
        random_state=seed,
    )
    counterfactual_model.fit(df.loc[pre_mask, stage1_features].to_numpy(), df.loc[pre_mask, "centered_log_streams"].to_numpy())

    pred_centered_log = counterfactual_model.predict(df[stage1_features].to_numpy())
    df["counterfactual_streams"] = np.exp(df["city_log_mean"].to_numpy() + pred_centered_log)

    # Double-ML orthogonalization: center each city's residual by its pre-campaign mean residual.
    raw_residual = df["spotify_streams"] - df["counterfactual_streams"]
    pre_residual_bias = raw_residual.loc[pre_mask].groupby(df.loc[pre_mask, "city"]).mean()
    df["counterfactual_streams"] = (
        df["counterfactual_streams"] + df["city"].map(pre_residual_bias).fillna(0.0)
    ).clip(lower=1.0)
    df["excess_streams"] = df["spotify_streams"] - df["counterfactual_streams"]
    df["relative_excess"] = df["excess_streams"] / df["counterfactual_streams"]

    # Stage 2: train Heterogeneous Uplift ML (CATE S-learner anchored at zero TikTok views).
    city_dummies = pd.get_dummies(df["city"], prefix="c", dtype=float)
    exposure_cols = ["intensity_t0", "intensity_t1", "intensity_t2", "intensity_roll3", "tiktok_views_share"]
    stage2_X = pd.concat([df[exposure_cols], df[["city_log_mean"]], city_dummies], axis=1)

    uplift_model = GradientBoostingRegressor(
        n_estimators=100,
        max_depth=3,
        learning_rate=0.06,
        min_samples_leaf=3,
        random_state=seed,
    )
    uplift_model.fit(stage2_X.to_numpy(), df["relative_excess"].to_numpy())

    zero_exposure_X = stage2_X.copy()
    for col in exposure_cols:
        zero_exposure_X[col] = 0.0

    cate_relative = uplift_model.predict(stage2_X.to_numpy()) - uplift_model.predict(zero_exposure_X.to_numpy())
    has_exposure = (df["intensity_roll3"] > 0).to_numpy()
    df["predicted_extra_streams"] = np.where(
        has_exposure,
        cate_relative * df["counterfactual_streams"].to_numpy(),
        0.0,
    )

    daily_estimates = _build_daily_estimates(df)
    city_summaries = _summarize_cities(df.loc[post_mask], n_boot=n_boot, seed=seed)
    return GeoLiftAnalysisResult(
        method=GEOLIFT_METHOD,
        total_panel_observations=len(df),
        cities=city_summaries,
        daily_rows=daily_estimates,
    )


def _build_panel_frame(
    city_rows: list[DailyCityInputRow], control_streams: list[pd.Series] | None
) -> pd.DataFrame:
    ordered = sorted(city_rows, key=lambda r: (r.city, r.day))
    records = [
        {
            "city": r.city,
            "country": r.country,
            "day": r.day,
            "ts": pd.Timestamp(r.day),
            "spotify_streams": int(r.spotify_streams),
            "tiktok_views_share": float(r.tiktok_views_share),
            "tiktok_views": int(r.tiktok_views),
            "source": r.source,
        }
        for r in ordered
    ]
    df = pd.DataFrame(records)
    if (df["spotify_streams"] <= 0).any():
        raise ValueError("City Spotify streams must be positive")

    df["log_streams"] = np.log(df["spotify_streams"].to_numpy(dtype=float))
    weekdays = np.array([d.weekday() for d in df["day"]], dtype=float)
    df["weekday_sin"] = np.sin(2.0 * np.pi * weekdays / 7.0)
    df["weekday_cos"] = np.cos(2.0 * np.pi * weekdays / 7.0)
    df["is_weekend"] = (weekdays >= 5).astype(float)

    city_order = {city: idx for idx, city in enumerate(sorted(df["city"].unique()))}
    df["city_code"] = df["city"].map(city_order).astype(float)

    if control_streams:
        control_log_mean = pd.concat([np.log(s) for s in control_streams], axis=1).mean(axis=1)
        centered_market = control_log_mean - float(control_log_mean.mean())
        df["market_log_dev"] = df["ts"].map(centered_market).fillna(0.0).astype(float)
    else:
        df["market_log_dev"] = 0.0

    # Per-city lagged daily TikTok exposure & local anomaly detection.
    city_median_streams = df.groupby("city")["spotify_streams"].transform("median").clip(lower=1.0)
    df["intensity_t0"] = df["tiktok_views"] / city_median_streams
    df["intensity_t1"] = df.groupby("city")["intensity_t0"].shift(1).fillna(0.0)
    df["intensity_t2"] = df.groupby("city")["intensity_t0"].shift(2).fillna(0.0)
    df["intensity_roll3"] = 0.25 * df["intensity_t0"] + 0.45 * df["intensity_t1"] + 0.30 * df["intensity_t2"]
    df["is_anomaly"] = _flag_city_anomalies(df)
    return df


def _flag_city_anomalies(df: pd.DataFrame, k: float = 2.5) -> np.ndarray:
    """Detect local daily spikes per city on daily TikTok views (and stream jumps when views are active)."""
    flags = np.zeros(len(df), dtype=bool)
    by_city_indices: dict[str, list[int]] = defaultdict(list)
    for idx, city in enumerate(df["city"]):
        by_city_indices[str(city)].append(idx)

    views_arr = df["tiktok_views"].to_numpy(dtype=float)
    for indices in by_city_indices.values():
        city_views = pd.Series(views_arr[indices])
        active_prior = city_views.where(city_views > 0).shift(1)
        med = active_prior.rolling(5, min_periods=2).median()
        mad = active_prior.rolling(5, min_periods=2).apply(
            lambda a: float(np.median(np.abs(a - np.median(a)))), raw=True
        ).fillna(0.0)
        for pos, row_idx in enumerate(indices):
            base = med.iloc[pos]
            if pd.notna(base) and base > 0:
                val = city_views.iloc[pos]
                floor = base + k * _MAD_TO_SIGMA * mad.iloc[pos]
                if val > k * base and val > floor:
                    flags[row_idx] = True
    return flags


def _build_daily_estimates(df: pd.DataFrame) -> list[CityDailyEstimate]:
    rows: list[CityDailyEstimate] = []
    for row in df.itertuples(index=False):
        rows.append(
            CityDailyEstimate(
                city=str(row.city),
                country=str(row.country),
                day=row.day,
                tiktok_views_share=round(float(row.tiktok_views_share), 4),
                tiktok_views=int(row.tiktok_views),
                spotify_streams=int(row.spotify_streams),
                counterfactual_streams=round(float(row.counterfactual_streams), 1),
                predicted_extra_streams=round(float(row.predicted_extra_streams), 1),
                is_anomaly=bool(row.is_anomaly),
                source=row.source,
            )
        )
    return rows


def _summarize_cities(campaign_df: pd.DataFrame, n_boot: int, seed: int) -> list[CityLiftSummaryResult]:
    rng = np.random.default_rng(seed)
    total_campaign_views = max(1, int(campaign_df["tiktok_views"].sum()))
    summaries: list[CityLiftSummaryResult] = []

    for city, group in campaign_df.groupby("city", sort=True):
        country = str(group["country"].iloc[0])
        source: DataSource = group["source"].iloc[0]
        city_views = int(group["tiktok_views"].sum())
        share = round(city_views / total_campaign_views, 4) if int(campaign_df["tiktok_views"].sum()) > 0 else round(float(group["tiktok_views_share"].mean()), 4)

        excess = group["excess_streams"].to_numpy(dtype=float)
        counterfactual_mean = float(group["counterfactual_streams"].mean())
        raw_point = float(excess.mean())

        n = len(excess)
        samples = rng.choice(excess, size=(n_boot, n), replace=True)
        raw_means = samples.mean(axis=1)
        dof_scale = math.sqrt(n / (n - 1)) if n > 1 else 1.0
        boots = raw_point + (raw_means - raw_point) * dof_scale
        raw_low, raw_high = (float(x) for x in np.percentile(boots, [2.5, 97.5]))

        point = float(round(raw_point))
        low = float(math.floor(raw_low)) if not (0.0 < raw_low < 1.0) else round(raw_low, 2)
        high = float(math.ceil(raw_high)) if not (-1.0 < raw_high < 0.0) else round(raw_high, 2)
        is_converting = bool(raw_low > 0.0 and low > 0.0)
        lift_pct = round(100.0 * raw_point / max(1.0, counterfactual_mean), 1)
        anomaly_days = int(group["is_anomaly"].sum())

        summaries.append(
            CityLiftSummaryResult(
                city=str(city),
                country=country,
                tiktok_views_share=share,
                total_tiktok_views=city_views,
                extra_streams_per_day=point,
                low=low,
                high=high,
                lift_percent=lift_pct,
                is_converting=is_converting,
                anomaly_days=anomaly_days,
                method=GEOLIFT_METHOD,
                source=source,
            )
        )

    return sorted(summaries, key=lambda c: (c.is_converting, c.extra_streams_per_day), reverse=True)
