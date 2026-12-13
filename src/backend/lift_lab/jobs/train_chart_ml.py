"""Train scikit-learn GradientBoostingRegressor for next-day Spotify anomalies
and export the trained ensemble BOTH locally (.joblib) and as a lightweight JSON tree bundle
for zero-Python cloud execution inside Next.js on Vercel.
"""
from __future__ import annotations

import csv
import json
import math
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor

from lift_lab.jobs.fetch_real_history import BUNDLE, TARGET_COUNTRIES

COUNTRY_LIST = list(TARGET_COUNTRIES.keys())
MODEL_METHOD = "spotify_gbr_next_day_v2"
SPOTIFY_1Y_CSV = Path(__file__).resolve().parents[2] / "data" / "cache" / "spotify_1y_11countries.csv"
LOCAL_JOBLIB_PATH = Path(__file__).resolve().parents[2] / "models" / "chart_trend_gbr.joblib"
CLOUD_JSON_PATH = (
    Path(__file__).resolve().parents[3] / "dashboard" / "lib" / "ml" / "trained_chart_gbr.json"
)


def build_feature_vector(
    prev_log_streams: float,
    momentum_3d: float,
    momentum_7d: float,
    prev_rank: int | None,
    day: date,
    country_code: str,
) -> list[float]:
    wd = day.weekday()
    angle = 2.0 * math.pi * wd / 7.0
    cc_idx = COUNTRY_LIST.index(country_code) if country_code in COUNTRY_LIST else 0
    return [
        prev_log_streams,
        momentum_3d,
        momentum_7d,
        (prev_rank / 200.0) if prev_rank is not None else 0.5,
        math.sin(angle),
        math.cos(angle),
        float(cc_idx),
    ]


def _load_spotify_series(source_path: Path) -> dict[tuple[str, str], list[tuple[date, int, int | None]]]:
    by_track_cc: dict[tuple[str, str], list[tuple[date, int, int | None]]] = defaultdict(list)
    if source_path.suffix.lower() == ".csv":
        with source_path.open("r", encoding="utf-8", errors="ignore", newline="") as handle:
            for row in csv.DictReader(handle):
                cc = (row.get("country") or "").strip().upper()
                if cc not in TARGET_COUNTRIES:
                    continue
                uri = (row.get("uri") or "").strip()
                day_str = (row.get("date") or "").strip()
                if not uri or not day_str:
                    continue
                try:
                    streams = int(float(row["streams"]))
                    rank = int(float(row["rank"]))
                except (KeyError, TypeError, ValueError):
                    continue
                if streams <= 0:
                    continue
                sid = uri.rsplit(":", 1)[-1]
                by_track_cc[(sid, cc)].append((date.fromisoformat(day_str), streams, rank if rank > 0 else None))
        return by_track_cc

    payload = json.loads(source_path.read_text(encoding="utf-8"))
    for sid, cc, iso_day, sp_streams, sp_rank, _yt_views, _yt_rank in payload["daily_rows"]:
        total = sp_streams or 0
        if total <= 0:
            continue
        by_track_cc[(sid, cc)].append((date.fromisoformat(iso_day), total, sp_rank))
    return by_track_cc


def train_and_export_model(bundle_path: Path | None = None) -> dict[str, Any]:
    path = bundle_path or (SPOTIFY_1Y_CSV if SPOTIFY_1Y_CSV.exists() else BUNDLE)
    print(f"Loading Spotify-only training data from {path.name}...")
    by_track_cc = _load_spotify_series(path)

    X_rows: list[list[float]] = []
    y_rows: list[float] = []
    days: list[date] = []
    for (_, cc), series in sorted(by_track_cc.items()):
        ordered = sorted(series, key=lambda item: item[0])
        if len(ordered) < 2:
            continue
        logs = [math.log(item[1]) for item in ordered]
        by_day = {item[0].toordinal(): value for item, value in zip(ordered, logs)}
        for idx in range(1, len(ordered)):
            gap_days = (ordered[idx][0] - ordered[idx - 1][0]).days
            if gap_days != 1:
                continue
            prev_log = logs[idx - 1]
            previous = ordered[idx - 1][0].toordinal()
            mom3 = prev_log - by_day.get(previous - 3, prev_log)
            mom7 = prev_log - by_day.get(previous - 7, prev_log)
            days.append(ordered[idx][0])
            feats = build_feature_vector(prev_log, mom3, mom7, ordered[idx - 1][2], ordered[idx][0], cc)
            delta_per_day = (logs[idx] - prev_log) / gap_days
            X_rows.append(feats)
            y_rows.append(delta_per_day)

    X = np.array(X_rows, dtype=float)
    y = np.array(y_rows, dtype=float)
    if len(set(days)) < 10:
        raise ValueError("Need at least ten distinct transition days for temporal validation")
    # Keep the most recent week unseen. Use only one-day transitions and no YouTube totals.
    cutoff = sorted(set(days))[-8]
    train = np.array([day <= cutoff for day in days])
    print(f"Spotify transitions: {train.sum()} train, {(~train).sum()} held out")

    # Pass 1: fit a robust Huber GBR so viral/campaign spike days don't skew the baseline.
    X_train = X[train]
    y_train = y[train]
    pass1 = GradientBoostingRegressor(
        loss="huber",
        alpha=0.85,
        n_estimators=60,
        max_depth=3,
        learning_rate=0.07,
        min_samples_leaf=10,
        subsample=0.85,
        random_state=42,
    )
    pass1.fit(X_train, y_train)
    pass1_residuals = y_train - pass1.predict(X_train)
    pass1_med = float(np.median(pass1_residuals))
    pass1_mad = float(np.median(np.abs(pass1_residuals - pass1_med)))
    pass1_scale = max(0.05, 1.4826 * pass1_mad)
    trim_threshold = 2.5
    organic_mask = np.abs(pass1_residuals - pass1_med) <= trim_threshold * pass1_scale
    trimmed_count = int((~organic_mask).sum())
    print(
        f"Pass 1 outlier trim: kept {int(organic_mask.sum())} organic days, "
        f"ignored {trimmed_count} boosted/spike days ({100.0 * trimmed_count / len(y_train):.2f}%, "
        f"|res| > {trim_threshold} * {pass1_scale:.4f})"
    )

    # Pass 2: train final robust organic baseline strictly on non-boosted days.
    gbr = GradientBoostingRegressor(
        loss="huber",
        alpha=0.9,
        n_estimators=75,
        max_depth=3,
        learning_rate=0.07,
        min_samples_leaf=10,
        subsample=0.85,
        random_state=42,
    )
    gbr.fit(X_train[organic_mask], y_train[organic_mask])

    preds = gbr.predict(X)
    residuals = (y_train - preds[train])[organic_mask]
    holdout = y[~train]
    error = holdout - preds[~train]
    metrics = {
        "from": min(day for day in days if day > cutoff).isoformat(),
        "through": max(days).isoformat(),
        "rows": int(len(error)),
        "maeLogDelta": round(float(np.mean(abs(error))), 6),
        "flatBaselineMae": round(float(np.mean(abs(holdout))), 6),
    }
    print(metrics)
    # Robust MAD-based residual scale on organic days so viral spikes don't inflate normal noise threshold.
    mad = float(np.median(np.abs(residuals - np.median(residuals))))
    residual_std = round(max(0.05, 1.4826 * mad), 5)

    LOCAL_JOBLIB_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": gbr, "residual_std": residual_std, "countries": COUNTRY_LIST}, LOCAL_JOBLIB_PATH)

    init_pred = float(np.asarray(gbr.init_.constant_).ravel()[0])
    trees_json: list[dict[str, Any]] = []
    for est_row in gbr.estimators_:
        tree = est_row[0].tree_
        trees_json.append(
            {
                "feature": [int(f) for f in tree.feature.tolist()],
                "threshold": [round(float(t), 8) for t in tree.threshold.tolist()],
                "left": [int(l) for l in tree.children_left.tolist()],
                "right": [int(r) for r in tree.children_right.tolist()],
                "value": [round(float(v[0][0]), 8) for v in tree.value.tolist()],
            }
        )

    exported = {
        "method": MODEL_METHOD,
        "loss": "huber",
        "trainedTransitions": int(organic_mask.sum()),
        "totalTrainTransitions": int(train.sum()),
        "trimmedBoostedRows": trimmed_count,
        "trimmedBoostedShare": round(trimmed_count / len(y_train), 4),
        "trimThresholdMad": trim_threshold,
        "trainedThrough": cutoff.isoformat(),
        "holdout": metrics,
        "countries": COUNTRY_LIST,
        "countryNames": TARGET_COUNTRIES,
        "initPrediction": round(init_pred, 8),
        "learningRate": float(gbr.learning_rate),
        "residualStd": residual_std,
        "anomalyZThreshold": 2.2,
        "trees": trees_json,
    }
    CLOUD_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    CLOUD_JSON_PATH.write_text(json.dumps(exported, separators=(",", ":")), encoding="utf-8")

    # Verify tree parity on a sample spanning train and holdout.
    max_diff = max(
        abs(_predict_from_json(exported, X[i].tolist()) - float(preds[i])) for i in np.linspace(0, len(X) - 1, min(500, len(X)), dtype=int)
    )
    assert max_diff < 1e-5, f"JSON export mismatch: {max_diff}"
    print(
        f"Saved local joblib ({LOCAL_JOBLIB_PATH.name}) and cloud JSON ({CLOUD_JSON_PATH.name}, "
        f"{CLOUD_JSON_PATH.stat().st_size / 1024:.1f} KB, parity max_diff={max_diff:.2e}, residual_std={residual_std})"
    )
    return exported


def _predict_from_json(model: dict[str, Any], features: list[float]) -> float:
    total = float(model["initPrediction"])
    lr = float(model["learningRate"])
    for tree in model["trees"]:
        node = 0
        while tree["left"][node] != -1:
            feat_idx = tree["feature"][node]
            node = tree["left"][node] if features[feat_idx] <= tree["threshold"][node] else tree["right"][node]
        total += lr * tree["value"][node]
    return total


if __name__ == "__main__":
    train_and_export_model()
