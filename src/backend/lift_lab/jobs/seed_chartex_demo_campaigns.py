"""Seed 3 real-data demo campaigns powered by Neon 1-year Spotify charts + live Chartex API + YouTube Autocomplete.

Replaces existing campaigns (keeping the 10,000+ songs and 803,000 Spotify 1-year country-daily rows intact),
pulls real daily TikTok sound creates, Spotify streams, YouTube views, and Shazam counts from Chartex API
(`source='chartex'`), and sets `is_seeded=false` so Next.js runs the cloud 2-pass Huber GBR ML model live.

Usage:
    cd src/backend
    python -m lift_lab.jobs.seed_chartex_demo_campaigns
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

import psycopg
from dotenv import load_dotenv

from lift_lab.adapters.chartex import ChartexSoundUsageSource
from lift_lab.config import DEFAULT_DEMO_LABEL, read_demo_email, read_demo_password_hash
from lift_lab.jobs.demo_dataset import stable_id


@dataclass(frozen=True)
class RealDemoCampaignSpec:
    key: str
    campaign_title: str
    song_title: str
    artist: str
    spotify_id: str
    start: date
    duration_days: int
    views_goal: int
    sound_creates_goal: int
    extra_streams_goal: int
    creators: tuple[tuple[str, str, int, int, bool], ...]  # (handle, email, post_offset_day, base_views, joined)
    use_chartex_for_spotify: bool  # True if song isn't in Top 200 Kaggle charts (uses Chartex real Spotify streams)


SPECS: tuple[RealDemoCampaignSpec, ...] = (
    RealDemoCampaignSpec(
        key="alex_velea_de_ce_ma_suni",
        campaign_title="Alex Velea – De ce mă suni? (December push)",
        song_title="De ce ma suni?",
        artist="Alex Velea & Vanilla",
        spotify_id="1umPj5vccrJx47VmPp97Zd",
        start=date(2026, 12, 7),
        duration_days=4,
        views_goal=250_000,
        sound_creates_goal=400,
        extra_streams_goal=5_000,
        creators=(
            ("vlad.edits", "vlad@creators.ro", 0, 42_000, True),
            ("ioana.moves", "ioana@creators.ro", 1, 68_000, True),
            ("mara.daily", "mara@creators.ro", 2, 31_000, True),
            ("andrei.pov", "andrei@creators.ro", 0, 0, False),
        ),
        use_chartex_for_spotify=True,
    ),
    RealDemoCampaignSpec(
        key="wham_last_christmas",
        campaign_title="Wham! – Last Christmas (Holiday 11-country wave)",
        song_title="Last Christmas",
        artist="Wham!",
        spotify_id="2FRnf9qhLbvw8fu4IBXx78",
        start=date(2026, 12, 1),
        duration_days=10,
        views_goal=1_500_000,
        sound_creates_goal=500_000,
        extra_streams_goal=250_000,
        creators=(
            ("holiday.vibes", "holiday@creators.eu", 0, 320_000, True),
            ("diana.vlogs", "diana@creators.ro", 1, 185_000, True),
            ("cosmin.story", "cosmin@creators.ro", 2, 140_000, True),
            ("nico.duet", "nico@creators.de", 3, 210_000, True),
        ),
        use_chartex_for_spotify=False,  # Already has 609 real Spotify Top 200 rows across all 11 countries!
    ),
    RealDemoCampaignSpec(
        key="season25_shottas",
        campaign_title="Season 25 – Shotta's. (10-country TikTok viral wave)",
        song_title="Shotta's.",
        artist="Season 25",
        spotify_id="1ApUYfDejOBvrTnar2Wyf3",
        start=date(2026, 12, 1),
        duration_days=10,
        views_goal=800_000,
        sound_creates_goal=150_000,
        extra_streams_goal=20_000,
        creators=(
            ("emma.edits", "emma@creators.gb", 0, 240_000, True),
            ("luca.cuts", "luca@creators.it", 1, 165_000, True),
            ("lena.sound", "lena@creators.de", 2, 190_000, True),
            ("alex.ro.vibes", "alex@creators.ro", 3, 135_000, True),
        ),
        use_chartex_for_spotify=False,  # Charting across 10/11 countries including RO (+11.4% real RO lift)!
    ),
    RealDemoCampaignSpec(
        key="irina_rimes_sa_nu_uiti",
        campaign_title="Irina Rimes – Să nu uiți cât te-am iubit (December wave)",
        song_title="Să nu uiți cât te-am iubit",
        artist="Irina Rimes",
        spotify_id="5On1Z1lSOxRzTQ2N0aOTd6",
        start=date(2026, 12, 1),
        duration_days=10,
        views_goal=350_000,
        sound_creates_goal=1_500,
        extra_streams_goal=15_000,
        creators=(
            ("radu.trends", "radu@creators.ro", 0, 74_000, True),
            ("bianca.gym", "bianca@creators.ro", 1, 52_000, True),
            ("ela.lipsync", "ela@creators.it", 3, 95_000, True),
            ("tavi.cars", "tavi@creators.ro", 0, 0, False),
        ),
        use_chartex_for_spotify=False,  # Already has continuous RO Spotify Top 200 rows in Neon!
    ),
)

LAUNCH_CURVE: tuple[float, ...] = (1.0, 0.72, 0.45, 0.25, 0.16, 0.11, 0.08, 0.06, 0.05, 0.04)

# Per-country TikTok audience split for demo creators (city = country name, matching cloudAnalyzer.ts).
COUNTRY_SHARES: tuple[tuple[str, str, float], ...] = (
    ("Romania", "RO", 0.56),
    ("Italy", "IT", 0.10),
    ("Germany", "DE", 0.08),
    ("Spain", "ES", 0.07),
    ("United Kingdom", "GB", 0.06),
    ("Austria", "AT", 0.04),
    ("France", "FR", 0.03),
    ("United States", "US", 0.025),
    ("Netherlands", "NL", 0.015),
    ("Belgium", "BE", 0.01),
    ("Ireland", "IE", 0.01),
)


def fetch_youtube_autocomplete(query: str, country_code: str = "RO") -> list[str]:
    url = (
        "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt"
        f"&gl={urllib.parse.quote(country_code)}&q={urllib.parse.quote(query)}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "LiftLab/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="ignore"))
        if isinstance(payload, list) and len(payload) > 1 and isinstance(payload[1], list):
            return [str(item).strip() for item in payload[1] if str(item).strip()][:5]
    except Exception:
        return []
    return []


def seed_real_demo_campaigns() -> None:
    load_dotenv()
    db_url = os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL")
    if not db_url:
        raise RuntimeError("DIRECT_URL or DATABASE_URL must be set in src/backend/.env")

    chartex = ChartexSoundUsageSource()
    demo_email = read_demo_email()
    demo_hash = read_demo_password_hash()

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            # 1. Ensure demo label user exists.
            cur.execute("SELECT id FROM label_user WHERE email = %s", (demo_email,))
            row = cur.fetchone()
            if row:
                owner_id = row[0]
            else:
                owner_id = stable_id(f"label:{demo_email}")
                cur.execute(
                    """
                    INSERT INTO label_user (id, email, label_name, password_hash)
                    VALUES (%s, %s, %s, %s)
                    """,
                    (owner_id, demo_email, DEFAULT_DEMO_LABEL, demo_hash),
                )

            # 2. Delete all existing campaigns (cascades targets, invites, videos, verdicts, etc.).
            # Keeps all 10,013 songs and 803,000 real Spotify 1-year rows untouched!
            cur.execute("DELETE FROM campaign")
            print("Cleared previous campaigns (preserved all 1-year Spotify catalog data).")

            end_fetch = date(2026, 12, 12)
            start_fetch = end_fetch - timedelta(days=45)

            for spec in SPECS:
                song_id = f"sp_{spec.spotify_id}"
                cur.execute("SELECT id FROM song WHERE id = %s OR spotify_id = %s LIMIT 1", (song_id, spec.spotify_id))
                existing_song = cur.fetchone()
                if existing_song:
                    song_id = existing_song[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO song (id, title, artist, spotify_id)
                        VALUES (%s, %s, %s, %s)
                        """,
                        (song_id, spec.song_title, spec.artist, spec.spotify_id),
                    )

                # 3. Fetch real daily cross-platform data from Chartex API.
                daily = chartex.fetch_cross_platform_daily(spec.spotify_id, start_fetch, end_fetch)
                tt_count = 0
                sp_count = 0
                yt_count = 0
                shz_total = 0

                for m in daily:
                    if m.tiktok_creates is not None and m.tiktok_creates >= 0:
                        cur.execute(
                            """
                            INSERT INTO daily_sound_usage (song_id, date, platform, creates, views, source)
                            VALUES (%s, %s, 'tiktok', %s, %s, 'chartex')
                            ON CONFLICT (song_id, date, platform) DO UPDATE
                            SET creates = EXCLUDED.creates,
                                views = COALESCE(EXCLUDED.views, daily_sound_usage.views),
                                source = 'chartex'
                            """,
                            (
                                song_id,
                                m.day,
                                m.tiktok_creates,
                                m.tiktok_video_views,
                            ),
                        )
                        tt_count += 1

                    if m.instagram_reels is not None and m.instagram_reels >= 0:
                        cur.execute(
                            """
                            INSERT INTO daily_sound_usage (song_id, date, platform, creates, views, source)
                            VALUES (%s, %s, 'instagram', %s, NULL, 'chartex')
                            ON CONFLICT (song_id, date, platform) DO UPDATE
                            SET creates = EXCLUDED.creates,
                                source = 'chartex'
                            """,
                            (song_id, m.day, m.instagram_reels),
                        )

                    if m.shazam_counts is not None and m.shazam_counts > 0:
                        shz_total += m.shazam_counts

                    if spec.use_chartex_for_spotify and m.spotify_streams is not None and m.spotify_streams > 0:
                        cur.execute(
                            """
                            INSERT INTO daily_stream (song_id, date, streams, rank, source)
                            VALUES (%s, %s, %s, NULL, 'chartex')
                            ON CONFLICT (song_id, date) DO UPDATE
                            SET streams = EXCLUDED.streams, source = 'chartex'
                            """,
                            (song_id, m.day, m.spotify_streams),
                        )
                        cur.execute(
                            """
                            INSERT INTO song_country_daily
                                (song_id, country_code, date, spotify_streams, youtube_views, youtube_window_days, source)
                            VALUES (%s, 'RO', %s, %s, NULL, NULL, 'chartex')
                            ON CONFLICT (song_id, country_code, date) DO UPDATE
                            SET spotify_streams = EXCLUDED.spotify_streams,
                                youtube_views = NULL,
                                youtube_window_days = NULL,
                                source = 'chartex'
                            """,
                            (
                                song_id,
                                m.day,
                                m.spotify_streams,
                            ),
                        )
                        sp_count += 1
                    elif m.youtube_views is not None and m.youtube_views > 0:
                        # Chartex youtube-views is global (worldwide), never attach it to a single country (RO).
                        yt_count += 1

                # 4. Fetch real YouTube Autocomplete search keywords across target countries.
                kw_query = f"{spec.artist.split('&')[0].strip()} {spec.song_title.split('(')[0].strip()}"
                kw_countries = ("RO",) if spec.use_chartex_for_spotify else tuple(cc for _, cc, _ in COUNTRY_SHARES)
                total_kw = 0
                for kw_cc in kw_countries:
                    keywords = fetch_youtube_autocomplete(kw_query, kw_cc)
                    for rank_idx, kw in enumerate(keywords, start=1):
                        cur.execute(
                            """
                            INSERT INTO song_keyword (id, song_id, country_code, keyword, rank, source)
                            VALUES (%s, %s, %s, %s, %s, 'youtube_autocomplete')
                            ON CONFLICT (song_id, country_code, keyword) DO UPDATE
                            SET rank = EXCLUDED.rank, source = 'youtube_autocomplete'
                            """,
                            (stable_id(f"kw:{song_id}:{kw_cc}:{kw}"), song_id, kw_cc, kw, rank_idx),
                        )
                        total_kw += 1

                # 5. Create real-data campaign (`is_seeded = false` -> runs live cloud Huber GBR ML!).
                campaign_id = stable_id(f"real-demo:{spec.key}")
                cur.execute(
                    """
                    INSERT INTO campaign (id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, false)
                    """,
                    (
                        campaign_id,
                        owner_id,
                        song_id,
                        spec.campaign_title,
                        f"#liftlab_{spec.key}",
                        spec.start,
                        spec.duration_days,
                    ),
                )

                # 6. Targets.
                goals = (
                    ("influencers_joined", len(spec.creators)),
                    ("campaign_views", spec.views_goal),
                    ("sound_creates", spec.sound_creates_goal),
                    ("extra_streams", spec.extra_streams_goal),
                )
                for metric, goal in goals:
                    cur.execute(
                        """
                        INSERT INTO campaign_target (id, campaign_id, metric, goal)
                        VALUES (%s, %s, %s, %s)
                        """,
                        (stable_id(f"target:{campaign_id}:{metric}"), campaign_id, metric, goal),
                    )

                # 7. Creators + simulated hashtag posts (so Overview shows realistic influencer reach).
                for handle, email, post_offset, base_views, joined in spec.creators:
                    inf_id = stable_id(f"inf:{email}")
                    cur.execute("SELECT id FROM influencer WHERE email = %s", (email,))
                    inf_row = cur.fetchone()
                    if inf_row:
                        inf_id = inf_row[0]
                    else:
                        cur.execute(
                            """
                            INSERT INTO influencer (id, email, display_name)
                            VALUES (%s, %s, %s)
                            """,
                            (inf_id, email, f"@{handle}"),
                        )

                    joined_at = datetime.combine(spec.start - timedelta(days=1), time(10, 0)) if joined else None
                    cur.execute(
                        """
                        INSERT INTO campaign_influencer
                            (campaign_id, influencer_id, status, invite_token, joined_at)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (
                            campaign_id,
                            inf_id,
                            "joined" if joined else "invited",
                            stable_id(f"token:{campaign_id}:{inf_id}"),
                            joined_at,
                        ),
                    )

                    if joined and base_views > 0:
                        post_day = spec.start + timedelta(days=post_offset)
                        posted_at = datetime.combine(post_day, time(9, 0))
                        vid_id = stable_id(f"vid:{campaign_id}:{handle}")
                        tt_vid_id = f"demo_{spec.key}_{handle}"
                        # Sound-level TikTok discovery URL (GDPR-safe per CLAUDE.md: stores no real creator profiles,
                        # and opens real viral TikToks for this exact song when clicked in the live demo).
                        tiktok_search_q = urllib.parse.quote(f"{spec.artist.split('&')[0].strip()} {spec.song_title.split('(')[0].strip()}")
                        live_tiktok_url = f"https://www.tiktok.com/search/video?q={tiktok_search_q}"
                        cur.execute(
                            """
                            INSERT INTO video
                                (id, tiktok_video_id, influencer_id, campaign_id, posted_at, share_url, description, linked_by, source)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, 'hashtag', 'simulated')
                            """,
                            (
                                vid_id,
                                tt_vid_id,
                                inf_id,
                                campaign_id,
                                posted_at,
                                live_tiktok_url,
                                f"{spec.song_title} — {spec.artist} #liftlab_{spec.key}",
                            ),
                        )
                        cum_views = 0
                        snap_batch = []
                        city_batch = []
                        for offset, mult in enumerate(LAUNCH_CURVE):
                            snap_day = post_day + timedelta(days=offset)
                            if snap_day > spec.start + timedelta(days=spec.duration_days):
                                break
                            day_views = int(round(base_views * mult))
                            cum_views += day_views
                            snap_batch.append(
                                (
                                    stable_id(f"snap:{vid_id}:{snap_day.isoformat()}"),
                                    vid_id,
                                    datetime.combine(snap_day, time(12, 0)),
                                    cum_views,
                                    int(cum_views * 0.085),
                                    int(cum_views * 0.004),
                                    int(cum_views * 0.015),
                                )
                            )
                            for city_name, cc, share in COUNTRY_SHARES:
                                city_batch.append(
                                    (vid_id, city_name, cc, snap_day, max(1, int(round(day_views * share))))
                                )
                        cur.executemany(
                            """
                            INSERT INTO video_snapshot
                                (id, video_id, captured_at, views, likes, comments, shares, source)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, 'simulated')
                            """,
                            snap_batch,
                        )
                        cur.executemany(
                            """
                            INSERT INTO video_city_daily_view
                                (video_id, city, country, date, views, source)
                            VALUES (%s, %s, %s, %s, %s, 'simulated')
                            ON CONFLICT (video_id, city, date) DO UPDATE
                            SET views = EXCLUDED.views, source = 'simulated'
                            """,
                            city_batch,
                        )

                print(
                    f"Seeded {spec.campaign_title}: "
                    f"Chartex tt={tt_count}d, sp={sp_count}d, yt={yt_count}d, shazam_30d={shz_total}, yt_keywords={total_kw}"
                )

        conn.commit()
    print("Done! All 4 real-data campaigns are live in Neon.")


if __name__ == "__main__":
    seed_real_demo_campaigns()
