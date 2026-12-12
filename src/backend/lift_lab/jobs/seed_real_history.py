"""Incremental, atomic catalog import. No changes to campaigns, users, invites or demo data."""
from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path
from typing import Any

from psycopg.types.json import Jsonb

from lift_lab.db.writer import connect, new_id
from lift_lab.jobs.fetch_real_history import BUNDLE, TARGET_COUNTRIES


def song_db_id(spotify_id: str) -> str:
    return f"sp_{spotify_id}"


def prepare_catalog(payload: dict[str, Any]) -> tuple[list[tuple], list[tuple], list[dict]]:
    if payload.get("version") != 2:
        raise ValueError("Rebuild with fetch_real_history first. Legacy snapshot dates are unverified.")
    songs = [(song_db_id(s["spotify_id"]), s["title"], s["artist"], s["spotify_id"]) for s in payload["songs"]]
    known = {s[-1] for s in songs}
    keywords = []
    for sid, items in payload["keywords_by_song"].items():
        if sid not in known:
            raise ValueError("Unknown keyword recording")
        for item in items:
            if item.get("source") != "youtube_autocomplete":
                raise ValueError("Unverified keyword")
            keywords.append((new_id(), song_db_id(sid), item["country_code"], item["keyword"], item["rank"]))
    rows = []
    seen = set()
    for sid, cc, day, sp, rank, yt, yr in payload["daily_rows"]:
        key = (sid, cc, day)
        window = payload["youtube_windows"].get(f"{sid}:{cc}:{day}")
        date.fromisoformat(day)
        if key in seen or sid not in known or cc not in TARGET_COUNTRIES:
            raise ValueError(f"Bad chart identity {key}")
        if (sp is None and yt is None) or (sp is not None and (sp <= 0 or not rank or not 1 <= rank <= 200)):
            raise ValueError(f"Invalid chart observation {key}")
        if yt is not None and (window not in (1, 2) or not yr or not 1 <= yr <= 100 or yt <= 0):
            raise ValueError(f"Unverified YouTube snapshot {key}")
        seen.add(key)
        rows.append(dict(sid=song_db_id(sid), cc=cc, day=day, sp=sp, sr=rank, yt=yt, yr=yr, days=window))
    if not rows:
        raise ValueError("Empty import")
    return songs, keywords, rows


def import_history(bundle_path: Path = BUNDLE, *, dry_run: bool = False) -> None:
    songs, keywords, rows = prepare_catalog(json.loads(bundle_path.read_text(encoding="utf-8")))
    print(f"{len(songs)} recordings, {len(keywords)} suggestions, {len(rows)} chart rows")
    if dry_run:
        return
    with connect() as connection, connection.cursor() as cur:
        cur.executemany(
            """INSERT INTO song (id, title, artist, spotify_id) VALUES (%s, %s, %s, %s)
               ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, artist=EXCLUDED.artist
               WHERE song.spotify_id=EXCLUDED.spotify_id""", songs,
        )
        cur.executemany(
            """INSERT INTO song_keyword (id, song_id, country_code, keyword, rank, source)
               VALUES (%s, %s, %s, %s, %s, 'youtube_autocomplete')
               ON CONFLICT (song_id, country_code, keyword) DO UPDATE
               SET rank=EXCLUDED.rank, source=EXCLUDED.source""", keywords,
        )
        for offset in range(0, len(rows), 1500):
            cur.execute(
                """WITH incoming AS (
                   SELECT * FROM jsonb_to_recordset(%s)
                   AS x(sid text, cc text, day date, sp integer, sr integer, yt integer, yr integer, days integer)
                ), merged AS (
                   INSERT INTO song_country_daily AS d
                     (song_id, country_code, date, spotify_streams, spotify_rank,
                      youtube_views, youtube_rank, youtube_window_days, source)
                   SELECT sid, cc, day, sp, sr, yt, yr, days, 'kworb' FROM incoming
                   ON CONFLICT (song_id,country_code,date) DO UPDATE SET
                     spotify_streams=COALESCE(EXCLUDED.spotify_streams, d.spotify_streams),
                     spotify_rank=COALESCE(EXCLUDED.spotify_rank, d.spotify_rank),
                     youtube_views=COALESCE(EXCLUDED.youtube_views, d.youtube_views),
                     youtube_rank=COALESCE(EXCLUDED.youtube_rank, d.youtube_rank),
                     youtube_window_days=COALESCE(EXCLUDED.youtube_window_days, d.youtube_window_days)
                   WHERE d.source='kworb'
                   RETURNING song_id, country_code, date, spotify_streams, spotify_rank
                )
                INSERT INTO daily_stream (song_id, date, streams, rank, source)
                SELECT song_id, date, spotify_streams, spotify_rank, 'kworb'
                FROM merged WHERE country_code='RO' AND spotify_streams IS NOT NULL
                ON CONFLICT (song_id,date) DO UPDATE SET streams=EXCLUDED.streams, rank=EXCLUDED.rank
                WHERE daily_stream.source='kworb'""",
                (Jsonb(rows[offset:offset + 1500]),),
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--bundle", type=Path, default=BUNDLE)
    args = parser.parse_args()
    import_history(args.bundle, dry_run=args.dry_run)
