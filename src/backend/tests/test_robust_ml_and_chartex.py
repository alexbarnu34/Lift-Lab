"""Tests for 2-pass Huber GBR boosted-day trimming and Chartex /songs/{id}/spotify/stats/all/ parsing."""
from __future__ import annotations

import csv
import json
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import lift_lab.jobs.train_chart_ml as train_mod
from lift_lab.adapters.chartex import ChartexSoundUsageSource


def test_two_pass_huber_trims_boosted_campaign_spikes(tmp_path: Path, monkeypatch) -> None:
    """Verify Pass-1 Huber GBR trims planted campaign boost spikes so Pass-2 learns clean organic baseline."""
    csv_path = tmp_path / "synthetic_spotify.csv"
    joblib_out = tmp_path / "gbr.joblib"
    json_out = tmp_path / "gbr.json"
    monkeypatch.setattr(train_mod, "LOCAL_JOBLIB_PATH", joblib_out)
    monkeypatch.setattr(train_mod, "CLOUD_JSON_PATH", json_out)

    start_day = date(2026, 10, 1)
    countries = ("RO", "IT", "DE", "GB")
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["country", "uri", "date", "streams", "rank"])
        writer.writeheader()
        for track_idx in range(6):
            uri = f"spotify:track:test{track_idx}"
            for cc_idx, cc in enumerate(countries):
                streams = 20_000 + track_idx * 3_000 + cc_idx * 2_500
                for offset in range(45):
                    d = start_day + timedelta(days=offset)
                    # Organic gentle decay (-0.5%/day) + planted +260% campaign boost spike on day 20 for track 0/1.
                    if track_idx in (0, 1) and offset == 20:
                        day_streams = int(streams * 3.6)
                    else:
                        streams = int(streams * 0.995)
                        day_streams = streams
                    writer.writerow(
                        {
                            "country": cc,
                            "uri": uri,
                            "date": d.isoformat(),
                            "streams": day_streams,
                            "rank": 20 + track_idx * 5,
                        }
                    )

    exported = train_mod.train_and_export_model(csv_path)
    assert exported["loss"] == "huber"
    assert exported["trimmedBoostedRows"] > 0
    assert exported["trainedTransitions"] < exported["totalTrainTransitions"]
    assert json_out.exists() and joblib_out.exists()

    # Clean organic prediction for a normal day should reflect slight negative decay, not be pulled positive by +260% spikes.
    normal_feats = train_mod.build_feature_vector(10.0, -0.015, -0.035, 30, date(2026, 11, 10), "RO")
    pred_delta = train_mod._predict_from_json(exported, normal_feats)
    assert -0.08 < pred_delta < 0.05


def test_chartex_songs_stats_all_tiktok_and_instagram() -> None:
    """Verify Chartex adapter against the live /songs/{id}/spotify/stats/all/ schema including Instagram Reels."""
    captured_urls: list[str] = []
    live_like_payload = {
        "data": {
            "song_name": "Stop The Wedding!",
            "statistics": [
                {
                    "date": "2026-12-09",
                    "tiktok-creates": 9347,
                    "spotify-streams": 4534110,
                    "youtube-views": 2402732,
                    "shazam-counts": 18074,
                    "instagram-reels": 2584,
                },
                {
                    "date": "2026-12-10",
                    "tiktok-creates": 10827,
                    "spotify-streams": 4557495,
                    "youtube-views": 2405432,
                    "shazam-counts": 18016,
                    "instagram-reels": 1833,
                },
            ],
        }
    }

    def fake_opener(req: urllib.request.Request, _timeout: float):
        captured_urls.append(req.full_url)
        return 200, {}, json.dumps(live_like_payload).encode("utf-8")

    tt_adapter = ChartexSoundUsageSource(app_id="id", app_token="tok", platform="tiktok", opener=fake_opener)
    ig_adapter = ChartexSoundUsageSource(app_id="id", app_token="tok", platform="instagram", opener=fake_opener)

    tt_rows = tt_adapter.fetch_daily_sound_usage("7MOO89Qv9AV7VZkt5mcqA8", date(2026, 12, 8), date(2026, 12, 11))
    ig_rows = ig_adapter.fetch_daily_sound_usage("7MOO89Qv9AV7VZkt5mcqA8", date(2026, 12, 8), date(2026, 12, 11))

    assert "songs/7MOO89Qv9AV7VZkt5mcqA8/spotify/stats/all/" in captured_urls[0]
    assert "mode=daily" in captured_urls[0]
    assert [r.creates for r in tt_rows] == [9347, 10827]
    assert [r.creates for r in ig_rows] == [2584, 1833]
    assert all(r.platform == "instagram" and r.source == "chartex" for r in ig_rows)
