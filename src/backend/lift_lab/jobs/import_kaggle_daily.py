"""Entry point: import the Kaggle "Top Spotify Songs in 73 Countries (Daily Updated)" CSV.

The file (universal_top_spotify_songs.csv) holds each country's daily Spotify top 50: rank only, no stream
counts. We keep the 11 markets Lift Lab covers, add songs by Spotify id (same `sp_<id>` ids as the kworb
catalog, so one song is one row across sources) and store each (song, country, day) rank with
source = kaggle and spotify_streams = NULL. A day a song was outside the top 50 stays missing, never zero.
Rows already in the database (the kworb history) are never overwritten.

    python -m lift_lab.jobs.import_kaggle_daily --csv ../dashboard/universal_top_spotify_songs.csv --dry-run
    python -m lift_lab.jobs.import_kaggle_daily --csv ../dashboard/universal_top_spotify_songs.csv
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from lift_lab.db.writer import connect
from lift_lab.jobs.fetch_real_history import TARGET_COUNTRIES

COLUMNS = ["spotify_id", "name", "artists", "daily_rank", "country", "snapshot_date"]


@dataclass(frozen=True)
class KaggleDaily:
    songs: pd.DataFrame  # id, title, artist, spotify_id
    ranks: pd.DataFrame  # song_id, country_code, date, spotify_rank


def song_id(spotify_id: str) -> str:
    return f"sp_{spotify_id}"


def read_kaggle_daily(csv_path: Path) -> KaggleDaily:
    raw = pd.read_csv(csv_path, usecols=COLUMNS, dtype=str, keep_default_na=False)
    raw = raw[raw["country"].isin(TARGET_COUNTRIES.keys()) & (raw["spotify_id"] != "")]
    raw = raw.assign(
        song_id=raw["spotify_id"].map(song_id),
        date=pd.to_datetime(raw["snapshot_date"]).dt.date,
        spotify_rank=raw["daily_rank"].astype(int),
    )
    # A song listed twice on one day keeps its best position.
    ranks = (
        raw.groupby(["song_id", "country", "date"], as_index=False)["spotify_rank"].min()
        .rename(columns={"country": "country_code"})
    )
    songs = (
        raw.sort_values("snapshot_date").groupby("spotify_id", as_index=False).last()
        .assign(id=lambda d: d["spotify_id"].map(song_id))
        .rename(columns={"name": "title", "artists": "artist"})[["id", "title", "artist", "spotify_id"]]
    )
    return KaggleDaily(songs=songs, ranks=ranks)


def describe(data: KaggleDaily) -> str:
    by_country = data.ranks.groupby("country_code")["date"].agg(["nunique", "min", "max"])
    lines = [f"{len(data.songs):,} songs, {len(data.ranks):,} daily ranks (top 50, no streams)"]
    lines += [f"  {cc}: {row['nunique']} days, {row['min']} to {row['max']}" for cc, row in by_country.iterrows()]
    return "\n".join(lines)


def write(data: KaggleDaily) -> tuple[int, int]:
    with connect() as connection, connection.cursor() as cursor:  # one transaction: all or nothing
        cursor.execute("CREATE TEMP TABLE kaggle_song (id text, title text, artist text, spotify_id text) ON COMMIT DROP")
        with cursor.copy("COPY kaggle_song FROM STDIN") as copy:
            for row in data.songs.itertuples(index=False):
                copy.write_row((row.id, row.title, row.artist, row.spotify_id))
        cursor.execute(
            "INSERT INTO song (id, title, artist, spotify_id) SELECT id, title, artist, spotify_id FROM kaggle_song "
            "ON CONFLICT (id) DO NOTHING"
        )
        new_songs = cursor.rowcount
        cursor.execute(
            "CREATE TEMP TABLE kaggle_rank (song_id text, country_code text, date date, spotify_rank int) ON COMMIT DROP"
        )
        with cursor.copy("COPY kaggle_rank FROM STDIN") as copy:
            for row in data.ranks.itertuples(index=False):
                copy.write_row((row.song_id, row.country_code, row.date, row.spotify_rank))
        cursor.execute(
            "INSERT INTO song_country_daily (song_id, country_code, date, spotify_rank, source) "
            "SELECT song_id, country_code, date, spotify_rank, 'kaggle'::data_source FROM kaggle_rank "
            "ON CONFLICT (song_id, country_code, date) DO NOTHING"
        )
        return new_songs, cursor.rowcount


def main() -> None:
    parser = argparse.ArgumentParser(description="Import Kaggle daily top-50 Spotify ranks for Lift Lab's 11 markets")
    parser.add_argument("--csv", type=Path, required=True, help="path to universal_top_spotify_songs.csv")
    parser.add_argument("--dry-run", action="store_true", help="read and summarise, no database")
    args = parser.parse_args()

    data = read_kaggle_daily(args.csv)
    print(describe(data))
    if args.dry_run:
        print("Dry run: nothing written.")
        return
    new_songs, new_ranks = write(data)
    print(f"Added {new_songs:,} songs and {new_ranks:,} daily ranks (existing rows left as they were).")


if __name__ == "__main__":
    main()
