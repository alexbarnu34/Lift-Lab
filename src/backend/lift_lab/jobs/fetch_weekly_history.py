"""Entry point: real WEEKLY Spotify chart history per country from kworb track pages.

kworb's track page holds two tables: the weekly chart history (about two years) and the daily one (about
a month). The daily one is already imported by fetch_real_history; this job reads the weekly one for every
catalog song and the 11 markets, and stores each week's rank and total streams in song_country_weekly
(source kworb). A week outside the chart stays missing, never zero. One cached request per song.

    python -m lift_lab.jobs.fetch_weekly_history --dry-run   # fetch and parse, print coverage, no database
    python -m lift_lab.jobs.fetch_weekly_history
"""
from __future__ import annotations

import argparse
import re
from dataclasses import dataclass
from datetime import date

from lift_lab.db.writer import connect
from lift_lab.jobs import fetch_real_history as kworb

_TABLE_RE = re.compile(r"<table[^>]*>(.*?)</table>", re.S)
PAUSE_S = 0.5  # polite pace: one page every half second


@dataclass(frozen=True)
class WeeklyRow:
    song_id: str
    country_code: str
    week: date
    rank: int
    streams: int


def parse_weekly_history(song_id: str, html: str) -> list[WeeklyRow]:
    """The first table on a kworb track page: 'Date | RO | DE ...' with 'rank (streams)' cells."""
    tables = _TABLE_RE.findall(html)
    if len(tables) < 2:  # a page with one table has no separate weekly history
        return []
    rows = kworb._TR_RE.findall(tables[0])
    if not rows:
        return []
    headers = [re.sub(r"<[^>]+>", "", th).strip().upper() for th in kworb._TH_RE.findall(rows[0])]
    if not headers or headers[0] != "DATE":
        return []
    columns = {i: cc for i, cc in enumerate(headers) if cc in kworb.TARGET_COUNTRIES}
    out: list[WeeklyRow] = []
    for tr in rows[1:]:
        cells = kworb._TD_RE.findall(tr)
        raw_date = re.sub(r"<[^>]+>", "", cells[0]).strip() if cells else ""
        if len(raw_date) != 10 or raw_date[4] != "/":
            continue  # the 'Total' row and anything that is not a dated week
        week = date.fromisoformat(raw_date.replace("/", "-"))
        for i, cc in columns.items():
            match = kworb._CELL_RANK_STREAMS_RE.search(cells[i]) if i < len(cells) else None
            if match:
                out.append(WeeklyRow(song_id, cc, week, int(match.group(1)), int(match.group(2).replace(",", ""))))
    return out


def catalog_songs() -> list[tuple[str, str]]:
    """(song id, Spotify id) of the songs the kworb catalog holds."""
    with connect() as connection:
        return connection.execute(
            "SELECT DISTINCT s.id, s.spotify_id FROM song s JOIN song_country_daily d ON d.song_id = s.id "
            "WHERE d.source = 'kworb'::data_source AND s.spotify_id IS NOT NULL ORDER BY s.id"
        ).fetchall()


def fetch_weekly(songs: list[tuple[str, str]]) -> list[WeeklyRow]:
    rows: list[WeeklyRow] = []
    for song_id, spotify_id in songs:
        html = kworb._fetch_cached_text(
            f"https://kworb.net/spotify/track/{spotify_id}.html",
            kworb.CACHE_ROOT / "tracks" / f"{spotify_id}.html",
            pause_s=PAUSE_S,
        )
        rows.extend(parse_weekly_history(song_id, html))
    return rows


def write(rows: list[WeeklyRow]) -> int:
    with connect() as connection, connection.cursor() as cursor:
        cursor.executemany(
            "INSERT INTO song_country_weekly (song_id, country_code, week_date, spotify_rank, spotify_streams, source) "
            "VALUES (%s, %s, %s, %s, %s, 'kworb'::data_source) "
            "ON CONFLICT (song_id, country_code, week_date) DO UPDATE "
            "SET spotify_rank = EXCLUDED.spotify_rank, spotify_streams = EXCLUDED.spotify_streams",
            [(r.song_id, r.country_code, r.week, r.rank, r.streams) for r in rows],
        )
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch real weekly Spotify chart history from kworb track pages")
    parser.add_argument("--dry-run", action="store_true", help="fetch and parse, no database writes")
    args = parser.parse_args()

    songs = catalog_songs()
    rows = fetch_weekly(songs)
    weeks = sorted({r.week for r in rows})
    print(f"{len(songs)} songs, {len(rows):,} weekly rows, {len({r.country_code for r in rows})} countries, "
          f"{weeks[0] if weeks else '-'} to {weeks[-1] if weeks else '-'}")
    if args.dry_run:
        print("Dry run: nothing written.")
        return
    print(f"Wrote {write(rows):,} weekly rows.")


if __name__ == "__main__":
    main()
