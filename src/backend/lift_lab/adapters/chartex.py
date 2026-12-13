"""Chartex API adapter for real sound-level TikTok/Instagram usage and cross-platform daily stats.

Auth uses Chartex's official headers (`X-APP-ID`, `X-APP-TOKEN`) against
`https://api.chartex.com/external/v1`. Missing days are omitted (never zero-filled).
Sound-level data only: no usernames, no profiles.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import date
from typing import Any, Callable

from lift_lab.ports import DailySoundUsageRow, SoundUsageSource
from lift_lab.ports.sources import Platform

DEFAULT_BASE_URL = "https://api.chartex.com/external/v1"
DEFAULT_TIMEOUT_SECONDS = 15.0


@dataclass(frozen=True)
class ChartexDailyMetrics:
    """Cross-platform daily snapshot returned by Chartex for one sound/song."""

    day: date
    tiktok_creates: int | None
    tiktok_video_views: int | None
    spotify_streams: int | None
    youtube_views: int | None
    instagram_reels: int | None
    shazam_counts: int | None
    countries: tuple[dict[str, Any], ...] = ()


class ChartexSoundUsageSource(SoundUsageSource):
    """Real source: the Chartex API, sound-level creates per day. Rows carry source='chartex'.

    Sound-level data only: no usernames, no profiles.
    """

    def __init__(
        self,
        app_id: str | None = None,
        app_token: str | None = None,
        sound_ids: dict[str, str] | None = None,
        *,
        base_url: str = DEFAULT_BASE_URL,
        platform: Platform = "tiktok",
        country_code: str | None = None,
        max_retries: int = 3,
        backoff_seconds: float = 1.0,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        opener: Callable[[urllib.request.Request, float], tuple[int, dict[str, str], bytes]] | None = None,
        sleeper: Callable[[float], None] = time.sleep,
    ) -> None:
        self._app_id = (app_id if app_id is not None else os.getenv("CHARTEX_APP_ID", "")).strip()
        self._app_token = (app_token if app_token is not None else os.getenv("CHARTEX_APP_TOKEN", "")).strip()
        self._sound_ids = dict(sound_ids or {})
        self._base_url = base_url.rstrip("/")
        self._platform: Platform = platform
        self._country_code = country_code.upper() if country_code else None
        self._max_retries = max_retries
        self._backoff_seconds = backoff_seconds
        self._timeout_seconds = timeout_seconds
        self._opener = opener or _default_http_get
        self._sleeper = sleeper

    def _require_credentials(self) -> None:
        if not self._app_id or not self._app_token:
            raise ValueError(
                "Chartex credentials missing: set CHARTEX_APP_ID and CHARTEX_APP_TOKEN in .env "
                "(free account at https://chartex.com gives 1,500 requests)."
            )

    def _resolve_sound_id(self, song_key: str) -> str:
        sound_id = self._sound_ids.get(song_key, song_key).strip()
        if not sound_id:
            raise ValueError(f"No Chartex sound ID mapped for song_key={song_key!r}")
        return sound_id

    def _request_json(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self._require_credentials()
        query = f"?{urllib.parse.urlencode(params)}" if params else ""
        url = f"{self._base_url}/{path.lstrip('/')}{query}"
        headers = {
            "X-APP-ID": self._app_id,
            "X-APP-TOKEN": self._app_token,
            "Accept": "application/json",
            "User-Agent": "LiftLab/1.0 (+hackathon-prototype)",
        }

        last_error: Exception | None = None
        for attempt in range(self._max_retries + 1):
            req = urllib.request.Request(url, headers=headers, method="GET")
            try:
                status, resp_headers, body = self._opener(req, self._timeout_seconds)
            except urllib.error.HTTPError as exc:
                status = exc.code
                resp_headers = dict(exc.headers.items()) if exc.headers else {}
                if status == 429 and attempt < self._max_retries:
                    retry_after = _parse_retry_after(resp_headers, self._backoff_seconds * (2**attempt))
                    self._sleeper(retry_after)
                    last_error = exc
                    continue
                raise
            if status == 429 and attempt < self._max_retries:
                retry_after = _parse_retry_after(resp_headers, self._backoff_seconds * (2**attempt))
                self._sleeper(retry_after)
                last_error = RuntimeError("Chartex API rate limit (HTTP 429)")
                continue
            if status >= 400:
                raise RuntimeError(f"Chartex API returned HTTP {status} for {url}")
            return json.loads(body.decode("utf-8"))

        raise RuntimeError(f"Chartex API failed after {self._max_retries} retries: {last_error}")

    def fetch_cross_platform_daily(
        self,
        sound_id: str,
        start: date,
        end: date,
        *,
        source_platform: str = "spotify",
        country_metrics: bool = True,
        endpoint_template: str = "songs/{platform_id}/{platform}/stats/all/",
    ) -> list[ChartexDailyMetrics]:
        """Fetch daily sound-level + cross-platform metrics from Chartex for one song/sound ID.

        Uses the official Chartex Songs Historical Stats endpoint:
            GET /external/v1/songs/{platform_id}/{platform}/stats/all/?mode=daily&limit_by_latest_days=...
        """
        days_span = max(1, (date.today() - start).days + 2)
        params: dict[str, Any] = {
            "mode": "daily",
            "limit_by_latest_days": min(days_span, 180),
        }
        if country_metrics:
            params["country_metrics"] = "true"
        payload = self._request_json(
            endpoint_template.format(
                platform_id=urllib.parse.quote(sound_id, safe=""),
                platform=urllib.parse.quote(source_platform, safe=""),
            ),
            params=params,
        )
        entries = _extract_stat_entries(payload)
        rows: list[ChartexDailyMetrics] = []
        for entry in entries:
            iso_day = entry.get("date") or entry.get("day")
            if not isinstance(iso_day, str):
                continue
            try:
                day = date.fromisoformat(iso_day[:10])
            except ValueError:
                continue
            if day < start or day > end:
                continue
            raw_countries = entry.get("country_metrics") or entry.get("countries") or []
            countries = tuple(c for c in raw_countries if isinstance(c, dict))
            rows.append(
                ChartexDailyMetrics(
                    day=day,
                    tiktok_creates=_as_int(entry.get("tiktok-creates") or entry.get("tiktok_creates") or entry.get("creates")),
                    tiktok_video_views=_as_int(entry.get("tiktok-video-views") or entry.get("tiktok_video_views") or entry.get("views")),
                    spotify_streams=_as_int(entry.get("spotify-streams") or entry.get("spotify_streams")),
                    youtube_views=_as_int(entry.get("youtube-views") or entry.get("youtube_views")),
                    instagram_reels=_as_int(entry.get("instagram-reels") or entry.get("instagram_reels")),
                    shazam_counts=_as_int(entry.get("shazam-counts") or entry.get("shazam_counts")),
                    countries=countries,
                )
            )
        rows.sort(key=lambda r: r.day)
        return rows

    def fetch_daily_sound_usage(self, song_key: str, start: date, end: date) -> list[DailySoundUsageRow]:
        """Daily creates (and views if known) of the song's sound, optionally filtered by country."""
        sound_id = self._resolve_sound_id(song_key)
        metrics = self.fetch_cross_platform_daily(sound_id, start, end)
        out: list[DailySoundUsageRow] = []
        for row in metrics:
            creates: int | None = None
            views: int | None = None
            if self._country_code:
                for country_entry in row.countries:
                    code = str(country_entry.get("country_code") or country_entry.get("country") or "").upper()
                    if code == self._country_code:
                        creates = _as_int(
                            country_entry.get("tiktok-creates")
                            or country_entry.get("tiktok_creates")
                            or country_entry.get("creates")
                        )
                        views = _as_int(
                            country_entry.get("tiktok-video-views")
                            or country_entry.get("tiktok_video_views")
                            or country_entry.get("views")
                        )
                        break
            elif self._platform == "instagram":
                creates = row.instagram_reels
                views = None
            else:
                creates = row.tiktok_creates
                views = row.tiktok_video_views

            # Never fabricate zeros for missing days.
            if creates is None:
                continue
            out.append(
                DailySoundUsageRow(
                    song_key=song_key,
                    day=row.day,
                    platform=self._platform,
                    creates=creates,
                    views=views,
                    source="chartex",
                )
            )
        return out


def _default_http_get(req: urllib.request.Request, timeout: float) -> tuple[int, dict[str, str], bytes]:
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return int(resp.status), dict(resp.headers.items()), resp.read()


def _parse_retry_after(headers: dict[str, str], fallback: float) -> float:
    for key, value in headers.items():
        if key.lower() == "retry-after":
            try:
                return max(0.0, float(value))
            except ValueError:
                return fallback
    return fallback


def _extract_stat_entries(payload: dict[str, Any]) -> list[dict[str, Any]]:
    data = payload.get("data", payload)
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)]
    if isinstance(data, dict):
        for key in ("statistics", "tiktok_video_counts", "counts", "items", "results"):
            candidate = data.get(key)
            if isinstance(candidate, list):
                return [item for item in candidate if isinstance(item, dict)]
    return []


def _as_int(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None
