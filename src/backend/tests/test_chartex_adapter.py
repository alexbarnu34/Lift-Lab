"""Unit tests for ChartexSoundUsageSource (offline, mocked HTTP)."""
from __future__ import annotations

import json
import urllib.request
from datetime import date

import pytest

from lift_lab.adapters.chartex import ChartexSoundUsageSource


SAMPLE_PAYLOAD = {
    "data": {
        "song_name": "Demo Track",
        "statistics": [
            {
                "date": "2026-12-01",
                "tiktok-creates": 1200,
                "tiktok-video-views": 450000,
                "spotify-streams": 28000,
                "youtube-views": 15000,
                "instagram-reels": 90,
                "shazam-counts": 310,
                "countries": [
                    {"country_code": "RO", "tiktok-creates": 410, "tiktok-video-views": 180000},
                    {"country_code": "DE", "tiktok-creates": 220, "tiktok-video-views": 95000},
                ],
            },
            {
                "date": "2026-12-02",
                "tiktok-creates": None,
                "tiktok-video-views": None,
                "countries": [],
            },
            {
                "date": "2026-12-03",
                "tiktok-creates": 2650,
                "tiktok-video-views": 980000,
                "youtube-views": 29000,
                "shazam-counts": 640,
                "countries": [
                    {"country_code": "RO", "tiktok-creates": 920, "tiktok-video-views": 410000},
                ],
            },
        ],
    }
}


def test_chartex_headers_and_omits_missing_days() -> None:
    captured_headers: dict[str, str] = {}

    def fake_opener(req: urllib.request.Request, _timeout: float):
        captured_headers.update({k.lower(): v for k, v in req.header_items()})
        return 200, {}, json.dumps(SAMPLE_PAYLOAD).encode("utf-8")

    adapter = ChartexSoundUsageSource(
        app_id="demo-app",
        app_token="demo-token",
        sound_ids={"song_1": "7321998877"},
        opener=fake_opener,
    )
    rows = adapter.fetch_daily_sound_usage("song_1", date(2026, 12, 1), date(2026, 12, 5))
    assert captured_headers["x-app-id"] == "demo-app"
    assert captured_headers["x-app-token"] == "demo-token"
    # Dec 2 had null creates and must be omitted, never zero-filled.
    assert [r.day for r in rows] == [date(2026, 12, 1), date(2026, 12, 3)]
    assert [r.creates for r in rows] == [1200, 2650]
    assert [r.views for r in rows] == [450000, 980000]
    assert all(r.source == "chartex" and r.platform == "tiktok" for r in rows)


def test_chartex_country_split_and_cross_platform() -> None:
    def fake_opener(_req: urllib.request.Request, _timeout: float):
        return 200, {}, json.dumps(SAMPLE_PAYLOAD).encode("utf-8")

    adapter = ChartexSoundUsageSource(
        app_id="demo-app",
        app_token="demo-token",
        sound_ids={"song_1": "7321998877"},
        country_code="RO",
        opener=fake_opener,
    )
    ro_rows = adapter.fetch_daily_sound_usage("song_1", date(2026, 12, 1), date(2026, 12, 5))
    assert [r.creates for r in ro_rows] == [410, 920]
    assert [r.views for r in ro_rows] == [180000, 410000]

    cross = adapter.fetch_cross_platform_daily("7321998877", date(2026, 12, 1), date(2026, 12, 5))
    assert cross[0].youtube_views == 15000
    assert cross[0].shazam_counts == 310
    assert cross[0].instagram_reels == 90


def test_chartex_retries_on_http_429() -> None:
    calls = {"n": 0}
    slept: list[float] = []

    def fake_opener(_req: urllib.request.Request, _timeout: float):
        calls["n"] += 1
        if calls["n"] == 1:
            return 429, {"Retry-After": "0.5"}, b""
        return 200, {}, json.dumps(SAMPLE_PAYLOAD).encode("utf-8")

    adapter = ChartexSoundUsageSource(
        app_id="demo-app",
        app_token="demo-token",
        opener=fake_opener,
        sleeper=slept.append,
    )
    rows = adapter.fetch_daily_sound_usage("7321998877", date(2026, 12, 1), date(2026, 12, 5))
    assert calls["n"] == 2
    assert slept == [0.5]
    assert len(rows) == 2


def test_chartex_requires_credentials() -> None:
    adapter = ChartexSoundUsageSource(app_id="", app_token="")
    with pytest.raises(ValueError, match="CHARTEX_APP_ID"):
        adapter.fetch_daily_sound_usage("7321998877", date(2026, 12, 1), date(2026, 12, 5))
