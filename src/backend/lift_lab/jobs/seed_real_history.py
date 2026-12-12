"""Wipe old campaigns/mock rows from Neon and load the 1-year real multi-country song & keyword catalog.

Leaves 0 pre-created campaigns in Neon: only the demo LabelUser (`demo@liftlab.test`),
the 350+ real songs (shared song_id across all countries), their real YouTube Autocomplete keywords,
and the 1-year daily Spotify Top 200 + YouTube Top 100 history (`song_country_daily` + RO `daily_stream`).
"""
from __future__ import annotations

import json
from pathlib import Path

from lift_lab.config import DEFAULT_DEMO_LABEL, read_demo_email, read_demo_password_hash
from lift_lab.db.writer import DatabaseWriter, connect, new_id
from lift_lab.jobs.demo_dataset import stable_id
from lift_lab.jobs.fetch_real_history import CACHE_ROOT


def song_db_id(spotify_id: str) -> str:
    return f"sp_{spotify_id}"


def seed_clean_real_history(bundle_path: Path | None = None) -> None:
    path = bundle_path or (CACHE_ROOT / "real_multicountry_1y.json")
    if not path.exists():
        raise FileNotFoundError(f"Real dataset bundle not found at {path}; run fetch_real_history first.")
    payload = json.loads(path.read_text(encoding="utf-8"))
    songs = payload["songs"]
    keywords_by_song = payload["keywords_by_song"]
    daily_rows = payload["daily_rows"]

    email = read_demo_email()
    pwd_hash = read_demo_password_hash()

    with connect() as connection:
        with connection.cursor() as cur:
            # Wipe all old campaigns, influencers, videos, verdicts, and old simulated songs cleanly.
            cur.execute(
                "TRUNCATE TABLE chat_message, chat_thread, verdict, lift_estimate, timing_check, anomaly, wave, "
                "video_snapshot, video, campaign_influencer, influencer, campaign_target, control_song, "
                "country_lift_estimate, campaign, song_keyword, song_country_daily, daily_sound_usage, "
                "daily_stream, song CASCADE"
            )

        writer = DatabaseWriter(connection)
        writer.upsert_label_user(email, pwd_hash, DEFAULT_DEMO_LABEL, id=stable_id("label-user"))

        with connection.cursor() as cur:
            # 1. Bulk load canonical songs (exact same song_id across all 11 countries).
            with cur.copy("COPY song (id, title, artist, spotify_id) FROM STDIN") as copy:
                for s in songs:
                    sid = s["spotify_id"]
                    copy.write_row((song_db_id(sid), s["title"], s["artist"], sid))

            # 2. Bulk load real YouTube Autocomplete keywords per song.
            seen_kw: set[tuple[str, str, str]] = set()
            kw_count = 0
            with cur.copy(
                "COPY song_keyword (id, song_id, country_code, keyword, rank, source) FROM STDIN"
            ) as copy:
                for sid, kw_items in keywords_by_song.items():
                    db_sid = song_db_id(sid)
                    for item in kw_items:
                        cc = str(item["country_code"])
                        kw = str(item["keyword"]).strip()
                        dedup_key = (db_sid, cc, kw.lower())
                        if not kw or dedup_key in seen_kw:
                            continue
                        seen_kw.add(dedup_key)
                        copy.write_row((new_id(), db_sid, cc, kw, int(item["rank"]), "kworb"))
                        kw_count += 1

            # 3. Deduplicate & bulk load 1-year multi-country daily Spotify Top 200 + YouTube Top 100 rows.
            merged_daily: dict[tuple[str, str, str], tuple[int | None, int | None, int | None, int | None]] = {}
            for sid, cc, iso_day, sp_streams, sp_rank, yt_views, yt_rank in daily_rows:
                key = (song_db_id(sid), cc, iso_day)
                if key in merged_daily:
                    prev_sp, prev_sr, prev_yt, prev_yr = merged_daily[key]
                    merged_daily[key] = (
                        sp_streams if sp_streams is not None else prev_sp,
                        sp_rank if sp_rank is not None else prev_sr,
                        yt_views if yt_views is not None else prev_yt,
                        yt_rank if yt_rank is not None else prev_yr,
                    )
                else:
                    merged_daily[key] = (sp_streams, sp_rank, yt_views, yt_rank)

            with cur.copy(
                "COPY song_country_daily (song_id, country_code, date, spotify_streams, spotify_rank, "
                "youtube_views, youtube_rank, source) FROM STDIN"
            ) as copy:
                for (db_sid, cc, iso_day), (sp_s, sp_r, yt_v, yt_r) in merged_daily.items():
                    copy.write_row((db_sid, cc, iso_day, sp_s, sp_r, yt_v, yt_r, "kworb"))

            # 4. Mirror Romania Spotify Top 200 daily streams into `daily_stream` so existing DiD queries work.
            ro_count = 0
            with cur.copy("COPY daily_stream (song_id, date, streams, rank, source) FROM STDIN") as copy:
                for (db_sid, cc, iso_day), (sp_s, sp_r, _, _) in merged_daily.items():
                    if cc == "RO" and sp_s is not None and sp_s > 0:
                        copy.write_row((db_sid, iso_day, sp_s, sp_r, "kworb"))
                        ro_count += 1

    print(
        f"Cleanly seeded Neon (0 campaigns): {len(songs)} real songs, {kw_count} YouTube keywords, "
        f"{len(merged_daily):,} multi-country daily chart rows ({ro_count:,} RO daily_stream rows)."
    )


if __name__ == "__main__":
    seed_clean_real_history()
