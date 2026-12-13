"""Replace historical chart data in Neon with the 1-year, 11-country Spotify dataset while preserving existing campaigns."""
from __future__ import annotations

import csv
from pathlib import Path

from lift_lab.db.writer import connect

CSV_PATH = Path(__file__).resolve().parents[2] / "data" / "cache" / "spotify_1y_11countries.csv"


def _spotify_id(uri: str) -> str:
    return uri.rsplit(":", 1)[-1].strip()


def _song_db_id(spotify_id: str) -> str:
    return f"sp_{spotify_id}"


def main() -> None:
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"Missing {CSV_PATH}; run filter_spotify_charts first.")

    songs: dict[str, tuple[str, str, str]] = {}  # db_id -> (title, artist, spotify_id)
    daily: dict[tuple[str, str, str], tuple[int, int]] = {}  # (db_id, CC, date) -> (streams, rank)

    with CSV_PATH.open("r", encoding="utf-8", errors="ignore", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            uri = (row.get("uri") or "").strip()
            if not uri:
                continue
            sp_id = _spotify_id(uri)
            db_id = _song_db_id(sp_id)
            cc = (row.get("country") or "").strip().upper()
            day = (row.get("date") or "").strip()
            if not cc or not day:
                continue
            try:
                rank = int(float(row["rank"]))
                streams = int(float(row["streams"]))
            except (KeyError, TypeError, ValueError):
                continue
            if streams <= 0 or rank <= 0:
                continue

            if db_id not in songs:
                title = (row.get("track_name") or "Unknown").strip()
                artist = (row.get("artist_names") or "Unknown").replace("|", ", ").strip()
                songs[db_id] = (title, artist, sp_id)
            daily[(db_id, cc, day)] = (streams, rank)

    print(f"Parsed {len(songs):,} unique songs and {len(daily):,} (song, country, date) rows.")

    with connect() as conn:
        with conn.cursor() as cur:
            # Keep existing campaigns intact; wipe old historical chart tables.
            cur.execute("TRUNCATE TABLE song_country_daily, song_keyword, daily_stream, daily_sound_usage")
            cur.execute(
                "DELETE FROM song WHERE id NOT IN (SELECT song_id FROM campaign) "
                "AND id NOT IN (SELECT song_id FROM control_song)"
            )
            cur.execute("SELECT id FROM song")
            existing_song_ids = {r[0] for r in cur.fetchall()}

            new_songs = [(db_id, t, a, sp_id) for db_id, (t, a, sp_id) in songs.items() if db_id not in existing_song_ids]
            with cur.copy("COPY song (id, title, artist, spotify_id) FROM STDIN") as copy:
                for row in new_songs:
                    copy.write_row(row)

            with cur.copy(
                "COPY song_country_daily (song_id, country_code, date, spotify_streams, spotify_rank, source) FROM STDIN"
            ) as copy:
                for (db_id, cc, day), (streams, rank) in daily.items():
                    copy.write_row((db_id, cc, day, streams, rank, "kaggle"))

            ro_rows = 0
            with cur.copy("COPY daily_stream (song_id, date, streams, rank, source) FROM STDIN") as copy:
                for (db_id, cc, day), (streams, rank) in daily.items():
                    if cc == "RO":
                        copy.write_row((db_id, day, streams, rank, "kaggle"))
                        ro_rows += 1

    print(
        f"Neon updated (campaigns preserved): +{len(new_songs):,} songs, "
        f"{len(daily):,} song_country_daily rows, {ro_rows:,} RO daily_stream rows."
    )


if __name__ == "__main__":
    main()
