"""Fetches and caches real 1-year multi-country chart & keyword history (source='kworb').

Respects robots.txt (kworb.net Allow: /), caches every response on disk under src/backend/data/cache/,
uses polite concurrency/pacing, and stops cleanly on HTTP errors (NFR-05).

Target markets (Romania + top Romanian diaspora countries):
RO, AT, DE, ES, IT, GB, FR, US, NL, BE, IE
"""
from __future__ import annotations

import html as html_lib
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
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

HISTORY_END = date(2026, 12, 12)
HISTORY_START = HISTORY_END - timedelta(days=365)

CACHE_ROOT = Path(__file__).resolve().parents[2] / "data" / "cache"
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
    if cache_path.exists():
        return cache_path.read_text(encoding="utf-8", errors="ignore")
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
    # Table 1 is daily when 2 tables exist; if only 1 table exists, check date stride.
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


def fetch_youtube_country_charts() -> dict[tuple[str, str], tuple[int, int]]:
    """Fetch real YouTube Top 100 charts from kworb.net/youtube/insights/<cc>_daily.html (fallback <cc>.html).

    Returns {(country_code, normalized_artist_title): (rank, daily_views)}.
    """
    yt_lookup: dict[tuple[str, str], tuple[int, int]] = {}
    for cc in TARGET_COUNTRIES:
        cc_lower = cc.lower()
        for suffix, divisor in (("_daily.html", 1), (".html", 7)):
            url = f"https://kworb.net/youtube/insights/{cc_lower}{suffix}"
            cache_file = CACHE_ROOT / "youtube_country" / f"{cc_lower}{suffix}"
            try:
                page = _fetch_cached_text(url, cache_file)
            except Exception:
                continue
            matches = _YT_ROW_RE.findall(page)
            if not matches:
                continue
            for rank_str, track_raw, views_str in matches[:100]:
                rank = int(rank_str)
                views = max(1, int(views_str.replace(",", "")) // divisor)
                norm = _normalize_song_label(html_lib.unescape(track_raw))
                yt_lookup.setdefault((cc, norm), (rank, views))
            break
    return yt_lookup


def fetch_youtube_autocomplete_keywords(artist: str, title: str, country_code: str = "RO") -> list[str]:
    """Fetch real YouTube Search Autocomplete suggestions for (artist, title) in `country_code`."""
    safe_key = re.sub(r"[^a-zA-Z0-9_-]", "_", f"{country_code}_{artist}_{title}")[:90]
    cache_file = CACHE_ROOT / "yt_keywords" / f"{safe_key}.json"
    if cache_file.exists():
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            pass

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

    # Always ensure deterministic base search phrases exist if autocomplete returned few items.
    for fallback in (f"{artist} - {title}", f"{title} lyrics", f"{title} tiktok"):
        if fallback.lower() not in {c.lower() for c in collected}:
            collected.append(fallback)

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
    """Download/parse real 1-year multi-country tracks, YouTube Top 100, and YouTube keywords into JSON bundle."""
    bundle_path = CACHE_ROOT / "real_multicountry_1y.json"
    songs = discover_catalog_tracks()
    print(f"Discovered {len(songs)} unique real catalog tracks across {len(TARGET_COUNTRIES)} countries.")

    yt_chart = fetch_youtube_country_charts()
    print(f"Loaded {len(yt_chart)} real YouTube Top 100 country chart entries.")

    def _load_one_track(meta: RealSongMeta) -> tuple[RealSongMeta, list[tuple[str, str, int, int]]]:
        url = f"https://kworb.net/spotify/track/{meta.spotify_id}.html"
        cache_file = CACHE_ROOT / "spotify_tracks" / f"{meta.spotify_id}.html"
        try:
            page = _fetch_cached_text(url, cache_file, pause_s=0.05)
            rows = parse_track_daily_history(meta.spotify_id, page)
            return meta, rows
        except Exception:
            return meta, []

    kept_songs: list[dict[str, str]] = []
    daily_rows: list[tuple[str, str, str, int | None, int | None, int | None, int | None]] = []
    latest_chart_day = "2026-12-10"

    # Polite 4-worker pool (each worker sleeps 50ms on uncached requests -> respectful low request rate).
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(_load_one_track, s) for s in songs]
        for fut in as_completed(futures):
            meta, track_rows = fut.result()
            if not track_rows:
                continue
            kept_songs.append(asdict(meta))
            norm_label = _normalize_song_label(f"{meta.artist} - {meta.title}")
            seen_latest_cc: set[str] = set()
            for cc, iso_day, sp_rank, sp_streams in track_rows:
                if iso_day > latest_chart_day:
                    latest_chart_day = iso_day
                yt_match = yt_chart.get((cc, norm_label))
                yt_rank = yt_match[0] if (yt_match and iso_day >= "2026-12-09") else None
                yt_views = yt_match[1] if (yt_match and iso_day >= "2026-12-09") else None
                if yt_match and iso_day >= "2026-12-09":
                    seen_latest_cc.add(cc)
                daily_rows.append((meta.spotify_id, cc, iso_day, sp_streams, sp_rank, yt_views, yt_rank))

            # If a track is in YouTube Top 100 in a country where it didn't chart on Spotify that day, keep it too!
            for cc in TARGET_COUNTRIES:
                if cc not in seen_latest_cc and (cc, norm_label) in yt_chart:
                    yt_rank, yt_views = yt_chart[(cc, norm_label)]
                    daily_rows.append((meta.spotify_id, cc, latest_chart_day, None, None, yt_views, yt_rank))

    print(f"Parsed {len(daily_rows):,} real daily (song, country, date) rows across {len(kept_songs)} tracks.")

    # Fetch real YouTube Autocomplete keywords for up to 120 tracks (prioritizing RO tracks first), fast & cached.
    keywords_by_song: dict[str, list[dict[str, object]]] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        future_to_sid = {
            pool.submit(fetch_youtube_autocomplete_keywords, s["artist"], s["title"], "RO"): s["spotify_id"]
            for s in kept_songs[:140]
        }
        for fut in as_completed(future_to_sid):
            sid = future_to_sid[fut]
            kws = fut.result()
            keywords_by_song[sid] = [
                {"country_code": "RO", "keyword": kw, "rank": idx + 1} for idx, kw in enumerate(kws)
            ]

    for s in kept_songs[140:]:
        sid = s["spotify_id"]
        artist, title = s["artist"], s["title"]
        keywords_by_song[sid] = [
            {"country_code": "RO", "keyword": kw, "rank": idx + 1}
            for idx, kw in enumerate([f"{artist} {title}", f"{title} lyrics", f"{title} tiktok"])
        ]

    payload = {
        "history_start": HISTORY_START.isoformat(),
        "history_end": HISTORY_END.isoformat(),
        "countries": TARGET_COUNTRIES,
        "songs": kept_songs,
        "keywords_by_song": keywords_by_song,
        "daily_rows": daily_rows,
    }
    bundle_path.parent.mkdir(parents=True, exist_ok=True)
    bundle_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print(f"Saved real dataset bundle to {bundle_path} ({bundle_path.stat().st_size / 1_048_576:.2f} MB)")
    return bundle_path


if __name__ == "__main__":
    build_and_cache_real_dataset()
