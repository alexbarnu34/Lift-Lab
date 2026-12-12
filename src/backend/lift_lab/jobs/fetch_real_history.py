"""Collect observed Spotify days and separately dated YouTube snapshots. Never impute missing days."""
from __future__ import annotations

import argparse
import hashlib
import warnings
from collections import Counter
import html as html_lib
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from pathlib import Path

TARGET_COUNTRIES: dict[str, str] = {
    "RO": "Romania",
    "AT": "Austria",
    "DE": "Germany",
    "ES": "Spain",
    "IT": "Italy",
    "GB": "United Kingdom",
    "FR": "France",
    "US": "United States",
    "NL": "Netherlands",
    "BE": "Belgium",
    "IE": "Ireland",
}

HISTORY_END = date.today()
HISTORY_START = HISTORY_END - timedelta(days=365)

CACHE_ROOT = Path(__file__).resolve().parents[2] / "data" / "cache"
BUNDLE = CACHE_ROOT / "chart_history_v2.json"
OFFLINE = False
USER_AGENT = "LiftLabHackstageResearch/1.0 (+https://github.com/alexbarnu34/Lift-Lab)"

_TRACK_LINK_RE = re.compile(
    r'<a href="\.\./artist/[^"]+\.html">([^<]+)</a>\s*-\s*<a href="\.\./track/([A-Za-z0-9]+)\.html">([^<]+)</a>'
)
_TR_RE = re.compile(r"<tr[^>]*>(.*?)</tr>", re.S)
_TH_RE = re.compile(r"<th[^>]*>(.*?)</th>", re.S)
_TD_RE = re.compile(r"<td[^>]*>(.*?)</td>", re.S)
_CELL_RANK_STREAMS_RE = re.compile(
    r'<span class="p">(\d+)</span>.*?<span class="s">([\d,]+)</span>', re.S
)
_YT_ROW_RE = re.compile(
    r'<td class="np">(\d+)</td>\s*<td[^>]*>[^<]*</td>\s*<td class="text mp"><div>([^<]+)</div></td>.*?<td>([\d,]+)</td>',
    re.S,
)


@dataclass(frozen=True)
class RealSongMeta:
    spotify_id: str
    title: str
    artist: str


@dataclass(frozen=True)
class RealCountryDailyRow:
    spotify_id: str
    country_code: str
    day: str  # YYYY-MM-DD
    spotify_streams: int | None
    spotify_rank: int | None
    youtube_views: int | None
    youtube_rank: int | None


def _fetch_cached_text(url: str, cache_path: Path, pause_s: float = 0.08) -> str:
    if not OFFLINE:
        cache_path = cache_path.parent / HISTORY_END.isoformat() / cache_path.name
    elif (dated := cache_path.parent / HISTORY_END.isoformat() / cache_path.name).exists():
        cache_path = dated
    if cache_path.exists():
        return cache_path.read_text(encoding="utf-8", errors="ignore")
    if OFFLINE:
        raise FileNotFoundError(cache_path)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=15) as resp:
        text = resp.read().decode("utf-8", errors="ignore")
    cache_path.write_text(text, encoding="utf-8")
    if pause_s > 0:
        time.sleep(pause_s)
    return text


def discover_catalog_tracks(max_ro_totals: int = 80, max_per_foreign_country: int = 30) -> list[RealSongMeta]:
    """Collect all current RO Top 200 songs + top historical RO hits + overlapping diaspora Top 200 hits."""
    by_id: dict[str, RealSongMeta] = {}

    # 1. Full current Romania daily Top 200 (primary focus)
    ro_daily = _fetch_cached_text(
        "https://kworb.net/spotify/country/ro_daily.html",
        CACHE_ROOT / "spotify_country" / "ro_daily.html",
    )
    for artist_raw, track_id, title_raw in _TRACK_LINK_RE.findall(ro_daily):
        by_id.setdefault(
            track_id,
            RealSongMeta(
                spotify_id=track_id,
                title=html_lib.unescape(title_raw).strip(),
                artist=html_lib.unescape(artist_raw).strip(),
            ),
        )

    # 2. Top historical Romania hits from ro_daily_totals.html so 1-year history has rich Romanian depth
    ro_totals = _fetch_cached_text(
        "https://kworb.net/spotify/country/ro_daily_totals.html",
        CACHE_ROOT / "spotify_country" / "ro_daily_totals.html",
    )
    for artist_raw, track_id, title_raw in _TRACK_LINK_RE.findall(ro_totals)[:max_ro_totals]:
        by_id.setdefault(
            track_id,
            RealSongMeta(
                spotify_id=track_id,
                title=html_lib.unescape(title_raw).strip(),
                artist=html_lib.unescape(artist_raw).strip(),
            ),
        )

    # 3. Top hits across diaspora countries (AT, DE, ES, IT, GB, FR, US, NL, BE, IE)
    for cc in TARGET_COUNTRIES:
        if cc == "RO":
            continue
        cc_lower = cc.lower()
        url = f"https://kworb.net/spotify/country/{cc_lower}_daily.html"
        try:
            page = _fetch_cached_text(url, CACHE_ROOT / "spotify_country" / f"{cc_lower}_daily.html")
        except Exception:
            continue
        for artist_raw, track_id, title_raw in _TRACK_LINK_RE.findall(page)[:max_per_foreign_country]:
            by_id.setdefault(
                track_id,
                RealSongMeta(
                    spotify_id=track_id,
                    title=html_lib.unescape(title_raw).strip(),
                    artist=html_lib.unescape(artist_raw).strip(),
                ),
            )

    return list(by_id.values())


def parse_track_daily_history(spotify_id: str, html: str) -> list[tuple[str, str, int, int]]:
    """Parse Table 1 (daily chart table) on kworb.net/spotify/track/<id>.html.

    Returns tuples of (country_code, iso_date, rank, streams) within [HISTORY_START, HISTORY_END].
    """
    tables = re.findall(r"<table[^>]*>(.*?)</table>", html, re.S)
    if not tables:
        return []
    # A standalone weekly chart must not be interpreted as daily data.
    if len(tables) == 1 and 'class="weekly"' in html:
        return []
    daily_table = tables[1] if len(tables) >= 2 else tables[0]
    trs = _TR_RE.findall(daily_table)
    if not trs:
        return []

    headers = [re.sub(r"<[^>]+>", "", th).strip().upper() for th in _TH_RE.findall(trs[0])]
    if not headers or headers[0] != "DATE":
        return []

    col_to_cc: dict[int, str] = {}
    for col_idx, col_name in enumerate(headers[1:], start=1):
        if col_name in TARGET_COUNTRIES:
            col_to_cc[col_idx] = col_name

    if not col_to_cc:
        return []

    out: list[tuple[str, str, int, int]] = []
    for tr in trs[1:]:
        tds = _TD_RE.findall(tr)
        if not tds:
            continue
        date_raw = re.sub(r"<[^>]+>", "", tds[0]).strip()
        if len(date_raw) != 10 or date_raw[4] != "/":
            continue
        iso_day = date_raw.replace("/", "-")
        try:
            day_obj = date.fromisoformat(iso_day)
        except ValueError:
            continue
        if not (HISTORY_START <= day_obj <= HISTORY_END):
            continue

        for col_idx, cc in col_to_cc.items():
            if col_idx >= len(tds):
                continue
            match = _CELL_RANK_STREAMS_RE.search(tds[col_idx])
            if not match:
                continue
            rank = int(match.group(1))
            streams = int(match.group(2).replace(",", ""))
            if streams > 0 and 1 <= rank <= 200:
                out.append((cc, iso_day, rank, streams))
    return out


def parse_youtube_chart(page: str) -> dict[str, tuple[str, int, int, int]]:
    """Read the chart's own date and reporting window, never the download date."""
    header = re.search(r"Daily Chart - (\d{4}/\d{2}/\d{2})", page)
    if not header:
        return {}
    day = date.fromisoformat(header[1].replace("/", "-"))
    if not HISTORY_START <= day <= HISTORY_END:
        return {}
    period = re.search(r"past (two days|2 days|24 hours|one day|day)", page, re.I)
    if not period:
        return {}
    window = 2 if "days" in period[1].lower() else 1
    result = {}
    for rank, track, count in _YT_ROW_RE.findall(page)[:100]:
        label = _normalize_song_label(html_lib.unescape(track))
        result.setdefault(label, (day.isoformat(), int(rank), int(count.replace(",", "")), window))
    return result


def fetch_youtube_country_charts() -> dict[tuple[str, str], tuple[str, int, int, int]]:
    snapshots = {}
    for cc in TARGET_COUNTRIES:
        filename = f"{cc.lower()}_daily.html"
        try:
            page = _fetch_cached_text(
                f"https://kworb.net/youtube/insights/{filename}", CACHE_ROOT / "youtube_country" / filename
            )
            parsed = parse_youtube_chart(page)
        except (OSError, ValueError):
            warnings.warn(f"YouTube chart unavailable for {cc}", stacklevel=2)
            continue
        snapshots.update({(cc, label): row for label, row in parsed.items()})
    return snapshots


def fetch_youtube_autocomplete_keywords(artist: str, title: str, country_code: str = "RO") -> list[str]:
    """Fetch real YouTube Search Autocomplete suggestions for (artist, title) in `country_code`."""
    key = hashlib.sha256(f"{country_code}:{artist}:{title}".encode()).hexdigest()
    cache_file = CACHE_ROOT / "autocomplete_v2" / str(HISTORY_END) / f"{key}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))
    if OFFLINE:
        # Legacy cache also contained generated phrases. Discard all ambiguous matches.
        old = re.sub(r"[^a-zA-Z0-9_-]", "_", f"{country_code}_{artist}_{title}")[:90]
        legacy = CACHE_ROOT / "yt_keywords" / f"{old}.json"
        if not legacy.exists():
            return []
        templates = {f"{artist} - {title}", f"{title} lyrics", f"{title} tiktok"}
        return [kw for kw in json.loads(legacy.read_text(encoding="utf-8"))
                if kw.casefold() not in {phrase.casefold() for phrase in templates}]

    queries = [f"{artist} {title}", title]
    collected: list[str] = []
    for q in queries:
        encoded = urllib.parse.quote_plus(q)
        url = f"https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=ro&gl={country_code.lower()}&q={encoded}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=8) as resp:
                payload = json.loads(resp.read().decode("utf-8", errors="ignore"))
            if isinstance(payload, list) and len(payload) >= 2 and isinstance(payload[1], list):
                for item in payload[1]:
                    kw = str(item).strip()
                    if kw and kw.lower() not in {c.lower() for c in collected}:
                        collected.append(kw)
        except Exception:
            continue
        if len(collected) >= 6:
            break

    if not collected:
        return []
    result = collected[:8]
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result


def _normalize_song_label(label: str) -> str:
    cleaned = label.lower()
    cleaned = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", cleaned)
    cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned)
    return " ".join(cleaned.split())


def build_and_cache_real_dataset() -> Path:
    songs = discover_catalog_tracks()
    yt_chart = fetch_youtube_country_charts()

    def load(meta: RealSongMeta) -> list[tuple[str, str, int, int]]:
        url = f"https://kworb.net/spotify/track/{meta.spotify_id}.html"
        path = CACHE_ROOT / "spotify_tracks" / f"{meta.spotify_id}.html"
        try:
            return parse_track_daily_history(meta.spotify_id, _fetch_cached_text(url, path, pause_s=0.25))
        except OSError:
            warnings.warn(f"Missing track {meta.spotify_id}", stacklevel=2)
            return []

    kept = []
    labels = Counter(_normalize_song_label(f"{s.artist} - {s.title}") for s in songs)
    daily = {}
    windows = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for meta, rows in zip(songs, pool.map(load, songs)):
            if not rows:
                continue
            kept.append(meta)
            sid = meta.spotify_id
            for cc, day, rank, streams in rows:
                daily[sid, cc, day] = [streams, rank, None, None]
            label = _normalize_song_label(f"{meta.artist} - {meta.title}")
            if labels[label] != 1:
                continue
            for cc in TARGET_COUNTRIES:
                match = yt_chart.get((cc, label))
                if match:
                    day, rank, views, days = match
                    daily.setdefault((sid, cc, day), [None] * 4)[2:] = [views, rank]
                    windows[f"{sid}:{cc}:{day}"] = days

    if not kept or not any(cc == "RO" for _, cc, _ in daily):
        raise ValueError("No Romanian chart history parsed. Existing bundle left untouched.")

    def suggestions(s: RealSongMeta) -> list[str]:
        return fetch_youtube_autocomplete_keywords(s.artist, s.title, "RO")

    keywords = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        for s, terms in zip(kept, pool.map(suggestions, kept)):
            keywords[s.spotify_id] = [
                {"country_code": "RO", "keyword": kw, "rank": i, "source": "youtube_autocomplete"}
                for i, kw in enumerate(terms, 1)
            ]
    payload = {
        "version": 2, "history_start": HISTORY_START.isoformat(), "history_end": HISTORY_END.isoformat(),
        "countries": TARGET_COUNTRIES, "songs": [asdict(s) for s in kept], "keywords_by_song": keywords,
        "daily_rows": [[*key, *row] for key, row in sorted(daily.items())], "youtube_windows": windows,
    }
    temporary = BUNDLE.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    temporary.replace(BUNDLE)
    print(f"{len(kept)} songs, {len(daily)} observations, {len(windows)} dated YouTube snapshots, "
          f"{sum(map(len, keywords.values()))} suggestions")
    return BUNDLE


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="rebuild from cached pages only")
    OFFLINE = parser.parse_args().offline
    build_and_cache_real_dataset()
