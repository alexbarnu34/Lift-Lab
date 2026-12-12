"""Import authorized Spotify Daily Top Songs CSV exports by country and chart date."""
from __future__ import annotations

import argparse
import csv
import re
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlsplit

COUNTRIES = ("RO", "AT", "DE", "ES", "IT", "GB", "FR", "US", "NL", "BE", "IE")
FILENAME = re.compile(r"(?:regional-(?P<cc>[a-z]{2})-daily|(?P<legacy>[a-z]{2})-daily)-(?P<day>\d{4}-\d{2}-\d{2})", re.I)
TRACK = re.compile(r"[A-Za-z0-9]{22}")


def track_id(value: str) -> str:
    value = value.strip()
    if value.startswith("spotify:track:"):
        value = value.removeprefix("spotify:track:")
    elif value.startswith("https://"):
        parsed = urlsplit(value)
        if parsed.netloc != "open.spotify.com" or not parsed.path.startswith("/track/"):
            raise ValueError(f"Invalid Spotify track URL {value!r}")
        value = parsed.path.removeprefix("/track/")
    if not TRACK.fullmatch(value):
        raise ValueError(f"Invalid Spotify track ID {value!r}")
    return value


def read_export(path: Path, country: str, day: date) -> list[tuple[str, str, str, int, int]]:
    entries = []
    with path.open(encoding="utf-8-sig", newline="") as file:
        # Older exports include a note before the header.
        first = file.readline()
        if not first.startswith("Note:"):
            file.seek(0)
        for line, row in enumerate(csv.DictReader(file, strict=True), start=2):
            fields = {
                re.sub(r"[^a-z0-9]", "", key.lower()): (value or "").strip()
                for key, value in row.items() if key is not None
            }
            try:
                row_country = fields.get("country") or fields.get("region")
                if row_country and row_country.upper() != country:
                    raise ValueError("country differs from filename")
                if fields.get("date") and date.fromisoformat(fields["date"]) != day:
                    raise ValueError("date differs from filename")
                uri = fields.get("uri") or fields.get("trackuri") or fields.get("url") or ""
                sid = track_id(uri)
                rank = int(fields.get("rank") or fields.get("position") or "")
                streams = int(fields["streams"].replace(",", ""))
                title = fields["trackname"]
                artist = fields.get("artistnames") or fields.get("artist")
                if not title or not artist or not 1 <= rank <= 200 or not 0 < streams <= 2_147_483_647:
                    raise ValueError("invalid title, artist, rank or stream count")
            except (KeyError, ValueError) as error:
                raise ValueError(f"{path.name}, CSV row {line}: {error}") from error
            entries.append((sid, title, artist, rank, streams))
    if not entries or len(entries) != len({r[0] for r in entries}) or sorted(r[3] for r in entries) != list(range(1, len(entries) + 1)):
        raise ValueError(f"{path.name}: empty export, duplicate track or nonconsecutive ranks")
    return entries


def collect(directory: Path, start: date, end: date):
    songs = {}
    observations = []
    coverage = defaultdict(dict)
    if not directory.is_dir():
        raise ValueError(f"CSV directory does not exist: {directory}")
    for path in sorted(directory.rglob("*.csv")):
        match = FILENAME.fullmatch(path.stem)
        if not match:
            continue
        country = (match["cc"] or match["legacy"]).upper()
        day = date.fromisoformat(match["day"])
        if country not in COUNTRIES or not start <= day <= end:
            continue
        if day in coverage[country]:
            raise ValueError(f"More than one CSV for {country} on {day}")
        entries = read_export(path, country, day)
        coverage[country][day] = len(entries)
        for sid, title, artist, rank, streams in entries:
            key = f"sp_{sid}"
            if key not in songs or day > songs[key][0]:
                songs[key] = (day, key, title, artist, sid)
            observations.append((key, country, day, rank, streams))
    return [song[1:] for song in songs.values()], observations, coverage


def publish(songs, observations) -> None:
    from lift_lab.db.writer import connect

    with connect() as connection, connection.cursor() as cur:
        cur.execute("CREATE TEMP TABLE spotify_song (id text, title text, artist text, spotify_id text) ON COMMIT DROP")
        cur.execute("CREATE TEMP TABLE spotify_observation (sid text, cc text, day date, rank int, streams int) ON COMMIT DROP")
        for table, rows in (("spotify_song", songs), ("spotify_observation", observations)):
            with cur.copy(f"COPY {table} FROM STDIN") as copy:
                for row in rows:
                    copy.write_row(row)
        cur.execute("""INSERT INTO song (id, title, artist, spotify_id)
                       SELECT id, title, artist, spotify_id FROM spotify_song ON CONFLICT (id) DO NOTHING""")
        cur.execute("""SELECT s.id FROM song s JOIN spotify_song i USING (id)
                       WHERE s.spotify_id IS DISTINCT FROM i.spotify_id LIMIT 1""")
        if cur.fetchone():
            raise ValueError("Catalog ID collision with a different recording")
        cur.execute("""INSERT INTO song_country_daily AS d (song_id, country_code, date, spotify_rank, spotify_streams, source)
                       SELECT sid, cc, day, rank, streams, 'spotify_charts' FROM spotify_observation
                       ON CONFLICT (song_id, country_code, date) DO UPDATE SET
                         spotify_rank=EXCLUDED.spotify_rank, spotify_streams=EXCLUDED.spotify_streams, source=EXCLUDED.source
                       WHERE d.source IN ('kworb', 'kaggle', 'spotify_charts')""")
        cur.execute("""INSERT INTO daily_stream AS d (song_id, date, rank, streams, source)
                       SELECT sid, day, rank, streams, 'spotify_charts' FROM spotify_observation WHERE cc='RO'
                       ON CONFLICT (song_id, date) DO UPDATE SET
                         rank=EXCLUDED.rank, streams=EXCLUDED.streams, source=EXCLUDED.source
                       WHERE d.source IN ('kworb', 'kaggle', 'spotify_charts')""")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--start", type=date.fromisoformat, required=True)
    parser.add_argument("--end", type=date.fromisoformat, required=True)
    parser.add_argument("--apply", action="store_true", help="Write after validating coverage for the requested period")
    parser.add_argument("--allow-short", action="store_true", help="Accept verified exports with fewer than 200 tracks")
    args = parser.parse_args()
    if args.end < args.start:
        parser.error("--end must be on or after --start")
    try:
        songs, observations, coverage = collect(args.directory, args.start, args.end)
    except (ValueError, csv.Error, OSError) as error:
        parser.error(str(error))
    days = [(args.start + timedelta(days=i)) for i in range((args.end - args.start).days + 1)]
    complete = True
    for cc in COUNTRIES:
        counts = coverage[cc]
        missing = [d for d in days if d not in counts]
        short = [d for d in days if 0 < counts.get(d, 0) < 200]
        complete = complete and not missing and (args.allow_short or not short)
        print(f"{cc}: {len(counts)}/{len(days)} days, {len(short)} short charts, {sum(counts.values()):,} rows")
        for label, dates in (("missing", missing), ("short", short)):
            if dates:
                print(f"  {label}: {', '.join(map(str, dates))}")
    print(f"{len(songs):,} recordings, {len(observations):,} chart rows")
    if args.apply:
        if not complete:
            parser.error("Incomplete date range. No database changes were made.")
        publish(songs, observations)
        print("Import committed.")


if __name__ == "__main__":
    main()
