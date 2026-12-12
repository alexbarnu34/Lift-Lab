"""Fetch real TikTok sound usage from the Chartex API for one song and upsert into Neon.

Usage (after setting CHARTEX_APP_ID, CHARTEX_APP_TOKEN, DIRECT_URL in src/backend/.env):
    python -m lift_lab.jobs.fetch_chartex_demo --song-id <db_song_id> --sound-id <tiktok_sound_id> --days 30
"""
from __future__ import annotations

import argparse
import os
from datetime import date, timedelta

import psycopg
from dotenv import load_dotenv

from lift_lab.adapters.chartex import ChartexSoundUsageSource


def import_chartex_sound_to_neon(
    song_id: str,
    sound_id: str,
    days: int = 30,
    country_code: str | None = None,
) -> int:
    load_dotenv()
    db_url = os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL")
    if not db_url:
        raise RuntimeError("DIRECT_URL or DATABASE_URL must be set in .env")

    end = date.today()
    start = end - timedelta(days=max(1, days))
    adapter = ChartexSoundUsageSource(sound_ids={song_id: sound_id}, country_code=country_code)
    rows = adapter.fetch_daily_sound_usage(song_id, start, end)
    if not rows:
        print(f"No Chartex rows returned for sound_id={sound_id} ({start}..{end}).")
        return 0

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            for row in rows:
                cur.execute(
                    """
                    INSERT INTO daily_sound_usage (id, song_id, day, platform, creates, views, source)
                    VALUES (gen_random_uuid()::text, %s, %s, %s, %s, %s, 'chartex')
                    ON CONFLICT (song_id, day, platform) DO UPDATE
                    SET creates = EXCLUDED.creates,
                        views = COALESCE(EXCLUDED.views, daily_sound_usage.views),
                        source = 'chartex'
                    """,
                    (song_id, row.day, row.platform, row.creates, row.views),
                )
        conn.commit()
    print(f"Upserted {len(rows)} Chartex daily_sound_usage rows for song_id={song_id} (sound_id={sound_id}).")
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Import real Chartex TikTok sound creates into Neon.")
    parser.add_argument("--song-id", required=True, help="Existing Song.id in Neon")
    parser.add_argument("--sound-id", required=True, help="Numeric TikTok sound ID from tiktok.com/music/<name>-<id>")
    parser.add_argument("--days", type=int, default=30, help="Number of recent days to request (default: 30)")
    parser.add_argument("--country", default=None, help="Optional ISO-2 country filter (e.g. RO)")
    args = parser.parse_args()
    import_chartex_sound_to_neon(args.song_id, args.sound_id, days=args.days, country_code=args.country)


if __name__ == "__main__":
    main()
