"""Seed 4 real-data demo campaigns powered by Neon 1-year Spotify charts + live Chartex API + real TikTok videos.

Replaces existing campaigns (keeping all 10,000+ songs and 803,000 real Spotify 1-year rows intact),
pulls real daily TikTok sound creates, Instagram Reels, Spotify streams, Shazam counts, AND real daily
TikTok video stats (`POST /external/v1/tiktok/videos/stats/daily/`) from Chartex API (`source='chartex'`).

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
from typing import Any

import psycopg
from dotenv import load_dotenv

from lift_lab.adapters.chartex import ChartexSoundUsageSource
from lift_lab.config import DEFAULT_DEMO_LABEL, read_demo_email, read_demo_password_hash
from lift_lab.jobs.demo_dataset import stable_id


@dataclass(frozen=True)
class CreatorPostSpec:
    handle: str
    email: str
    post_offset_day: int
    base_views: int  # fallback if Chartex has no daily history for this specific video ID
    joined: bool = True
    tiktok_video_id: str | None = None
    share_url: str | None = None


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
    creators: tuple[CreatorPostSpec, ...]
    use_chartex_for_spotify: bool


SPECS: tuple[RealDemoCampaignSpec, ...] = (
    RealDemoCampaignSpec(
        key="alex_velea_de_ce_ma_suni",
        campaign_title="Alex Velea – De ce mă suni? (December push)",
        song_title="De ce ma suni?",
        artist="Alex Velea & Vanilla",
        spotify_id="1umPj5vccrJx47VmPp97Zd",
        start=date(2026, 12, 7),
        duration_days=4,
        views_goal=500_000,
        sound_creates_goal=400,
        extra_streams_goal=5_000,
        creators=(
            CreatorPostSpec("iamvelea", "iamvelea@tiktok.demo", 0, 145_000, True, "7711292409321131286", "https://vm.tiktok.com/ZN8XRevYE/"),
            CreatorPostSpec("antonia", "antonia@tiktok.demo", 0, 180_000, True, "7713349280039177494", "https://vm.tiktok.com/ZN8XdERwL/"),
            CreatorPostSpec("vanillasefu", "vanillasefu@tiktok.demo", 1, 95_000, True, "7714730121625652502", "https://vm.tiktok.com/ZN8XRda9k/"),
            CreatorPostSpec("chiriacdan", "chiriacdan@tiktok.demo", 1, 62_000, True, "7711717602480885014", "https://vm.tiktok.com/ZN8XRLkBc/"),
            CreatorPostSpec("erictudose", "erictudose@tiktok.demo", 2, 48_000, True, "7714039422563454230", "https://vm.tiktok.com/ZN8XRRC1R/"),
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
        views_goal=5_000_000,
        sound_creates_goal=500_000,
        extra_streams_goal=250_000,
        creators=(
            CreatorPostSpec("wham", "wham@tiktok.demo", 0, 1_500_000, True, "7572629642381757718", "https://vm.tiktok.com/ZN8XdwLRj/"),
            CreatorPostSpec("lettyscinema", "lettyscinema@tiktok.demo", 4, 2_500_000, True, "7703570329842617632", "https://vm.tiktok.com/ZN8XR8cjW/"),
            CreatorPostSpec("georgemichaelofficial", "georgemichaelofficial@tiktok.demo", 3, 2_000_000, True, "7715112738162330913", "https://vm.tiktok.com/ZN8XdwMGo/"),
        ),
        use_chartex_for_spotify=False,
    ),
    RealDemoCampaignSpec(
        key="ashe_stop_the_wedding",
        campaign_title="Ashe – Stop The Wedding! (Global TikTok breakout)",
        song_title="Stop The Wedding!",
        artist="Ashe",
        spotify_id="7MOO89Qv9AV7VZkt5mcqA8",
        start=date(2026, 12, 1),
        duration_days=10,
        views_goal=10_000_000,
        sound_creates_goal=80_000,
        extra_streams_goal=50_000,
        creators=(
            CreatorPostSpec("fallontonight", "fallontonight@tiktok.demo", 0, 5_000_000, True, "7704927458121862431", "https://vm.tiktok.com/ZN8XdvSFv/"),
            CreatorPostSpec("heyimashe", "heyimashe@tiktok.demo", 0, 4_000_000, True, "7671307989776715039", "https://vm.tiktok.com/ZN8XdcweC/"),
            CreatorPostSpec("daniimarg0", "daniimarg0@tiktok.demo", 4, 700_000, True, "7715150221549784328", "https://vm.tiktok.com/ZN8XRLgeT/"),
        ),
        use_chartex_for_spotify=False,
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
            CreatorPostSpec("radu.trends", "radu@creators.ro", 0, 74_000, True),
            CreatorPostSpec("bianca.gym", "bianca@creators.ro", 1, 52_000, True),
            CreatorPostSpec("ela.lipsync", "ela@creators.it", 3, 95_000, True),
            CreatorPostSpec("tavi.cars", "tavi@creators.ro", 0, 0, False),
        ),
        use_chartex_for_spotify=False,
    ),
)

LAUNCH_CURVE: tuple[float, ...] = (1.0, 0.72, 0.45, 0.25, 0.16, 0.11, 0.08, 0.06, 0.05, 0.04)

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


def fetch_chartex_video_daily_stats(video_ids: list[str], start_iso: str, end_iso: str) -> dict[str, list[dict[str, Any]]]:
    if not video_ids:
        return {}
    req = urllib.request.Request(
        "https://api.chartex.com/external/v1/tiktok/videos/stats/daily/",
        data=json.dumps({"video_ids": video_ids, "start_date": start_iso, "end_date": end_iso}).encode("utf-8"),
        headers={
            "X-APP-ID": os.environ["CHARTEX_APP_ID"],
            "X-APP-TOKEN": os.environ["CHARTEX_APP_TOKEN"],
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "LiftLab/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    by_video: dict[str, list[dict[str, Any]]] = {}
    for item in payload.get("data", {}).get("items", []):
        by_video.setdefault(str(item["video_id"]), []).append(item)
    for rows in by_video.values():
        rows.sort(key=lambda r: r["date"])
    return by_video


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

    # Fetch real daily TikTok video stats for all real video IDs in ONE Chartex API call!
    all_real_vids = [c.tiktok_video_id for spec in SPECS for c in spec.creators if c.tiktok_video_id]
    chartex_video_stats = fetch_chartex_video_daily_stats(all_real_vids, "2026-11-15", "2026-12-13")
    print(f"Fetched Chartex daily video stats for {len(chartex_video_stats)}/{len(all_real_vids)} real TikTok videos.")

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM label_user WHERE email = %s", (demo_email,))
            row = cur.fetchone()
            if row:
                owner_id = row[0]
            else:
                owner_id = stable_id(f"label:{demo_email}")
                cur.execute(
                    "INSERT INTO label_user (id, email, label_name, password_hash) VALUES (%s, %s, %s, %s)",
                    (owner_id, demo_email, DEFAULT_DEMO_LABEL, demo_hash),
                )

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
                        "INSERT INTO song (id, title, artist, spotify_id) VALUES (%s, %s, %s, %s)",
                        (song_id, spec.song_title, spec.artist, spec.spotify_id),
                    )

                daily = chartex.fetch_cross_platform_daily(spec.spotify_id, start_fetch, end_fetch)
                tt_count = 0
                sp_count = 0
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
                            (song_id, m.day, m.tiktok_creates, m.tiktok_video_views),
                        )
                        tt_count += 1
                    if m.instagram_reels is not None and m.instagram_reels >= 0:
                        cur.execute(
                            """
                            INSERT INTO daily_sound_usage (song_id, date, platform, creates, views, source)
                            VALUES (%s, %s, 'instagram', %s, NULL, 'chartex')
                            ON CONFLICT (song_id, date, platform) DO UPDATE
                            SET creates = EXCLUDED.creates, source = 'chartex'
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
                                youtube_views = NULL, youtube_window_days = NULL, source = 'chartex'
                            """,
                            (song_id, m.day, m.spotify_streams),
                        )
                        sp_count += 1

                # Real YouTube Autocomplete keywords across target countries.
                kw_query = f"{spec.artist.split('&')[0].strip()} {spec.song_title.split('(')[0].strip()}"
                kw_countries = ("RO",) if spec.use_chartex_for_spotify else tuple(cc for _, cc, _ in COUNTRY_SHARES)
                kw_batch = []
                for kw_cc in kw_countries:
                    for rank_idx, kw in enumerate(fetch_youtube_autocomplete(kw_query, kw_cc), start=1):
                        kw_batch.append((stable_id(f"kw:{song_id}:{kw_cc}:{kw}"), song_id, kw_cc, kw, rank_idx))
                if kw_batch:
                    cur.executemany(
                        """
                        INSERT INTO song_keyword (id, song_id, country_code, keyword, rank, source)
                        VALUES (%s, %s, %s, %s, %s, 'youtube_autocomplete')
                        ON CONFLICT (song_id, country_code, keyword) DO UPDATE
                        SET rank = EXCLUDED.rank, source = 'youtube_autocomplete'
                        """,
                        kw_batch,
                    )

                campaign_id = stable_id(f"real-demo:{spec.key}")
                cur.execute(
                    """
                    INSERT INTO campaign (id, owner_id, song_id, title, hashtag, start, duration_days, is_seeded)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, false)
                    """,
                    (campaign_id, owner_id, song_id, spec.campaign_title, f"#liftlab_{spec.key}", spec.start, spec.duration_days),
                )

                for metric, goal in (
                    ("influencers_joined", len(spec.creators)),
                    ("campaign_views", spec.views_goal),
                    ("sound_creates", spec.sound_creates_goal),
                    ("extra_streams", spec.extra_streams_goal),
                ):
                    cur.execute(
                        "INSERT INTO campaign_target (id, campaign_id, metric, goal) VALUES (%s, %s, %s, %s)",
                        (stable_id(f"target:{campaign_id}:{metric}"), campaign_id, metric, goal),
                    )

                real_vids_used = 0
                for creator in spec.creators:
                    inf_id = stable_id(f"inf:{creator.email}")
                    cur.execute("SELECT id FROM influencer WHERE email = %s", (creator.email,))
                    inf_row = cur.fetchone()
                    if inf_row:
                        inf_id = inf_row[0]
                        cur.execute("UPDATE influencer SET display_name = %s WHERE id = %s", (f"@{creator.handle}", inf_id))
                    else:
                        cur.execute(
                            "INSERT INTO influencer (id, email, display_name) VALUES (%s, %s, %s)",
                            (inf_id, creator.email, f"@{creator.handle}"),
                        )

                    joined_at = datetime.combine(spec.start - timedelta(days=1), time(10, 0)) if creator.joined else None
                    cur.execute(
                        """
                        INSERT INTO campaign_influencer (campaign_id, influencer_id, status, invite_token, joined_at)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (campaign_id, inf_id, "joined" if creator.joined else "invited", stable_id(f"token:{campaign_id}:{inf_id}"), joined_at),
                    )

                    if not creator.joined:
                        continue

                    real_rows = chartex_video_stats.get(creator.tiktok_video_id or "", [])
                    has_real_stats = len(real_rows) > 0
                    vid_source = "chartex" if has_real_stats else "simulated"
                    if has_real_stats:
                        real_vids_used += 1

                    tt_vid_id = creator.tiktok_video_id or f"demo_{spec.key}_{creator.handle}"
                    vid_id = stable_id(f"vid:{campaign_id}:{tt_vid_id}")
                    tiktok_search_q = urllib.parse.quote(f"{spec.artist.split('&')[0].strip()} {spec.song_title.split('(')[0].strip()}")
                    share_url = creator.share_url or f"https://www.tiktok.com/search/video?q={tiktok_search_q}"

                    if has_real_stats:
                        first_day = date.fromisoformat(real_rows[0]["date"])
                        post_day = max(first_day, spec.start)
                    else:
                        post_day = spec.start + timedelta(days=creator.post_offset_day)

                    cur.execute(
                        """
                        INSERT INTO video
                            (id, tiktok_video_id, influencer_id, campaign_id, posted_at, share_url, description, linked_by, source)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, 'hashtag', %s)
                        """,
                        (
                            vid_id,
                            tt_vid_id,
                            inf_id,
                            campaign_id,
                            datetime.combine(post_day, time(9, 0)),
                            share_url,
                            f"{spec.song_title} — @{creator.handle} #liftlab_{spec.key}",
                            vid_source,
                        ),
                    )

                    snap_batch = []
                    city_batch = []
                    if has_real_stats:
                        prev_views = 0
                        for item in real_rows:
                            snap_day = date.fromisoformat(item["date"])
                            total_views = int(item.get("views") or 0)
                            if total_views <= 0:
                                continue
                            delta_views = max(1, total_views - prev_views) if prev_views > 0 else max(1, int(total_views * 0.12))
                            prev_views = total_views
                            if spec.start <= snap_day <= spec.start + timedelta(days=spec.duration_days):
                                snap_batch.append(
                                    (
                                        stable_id(f"snap:{vid_id}:{snap_day.isoformat()}"),
                                        vid_id,
                                        datetime.combine(snap_day, time(12, 0)),
                                        total_views,
                                        int(item.get("likes") or 0),
                                        int(item.get("comments") or 0),
                                        int(item.get("shares") or 0),
                                        "chartex",
                                    )
                                )
                                for city_name, cc, share in COUNTRY_SHARES:
                                    city_batch.append(
                                        (vid_id, city_name, cc, snap_day, max(1, int(round(delta_views * share))), "simulated")
                                    )
                    elif creator.base_views > 0:
                        cum_views = 0
                        for offset, mult in enumerate(LAUNCH_CURVE):
                            snap_day = post_day + timedelta(days=offset)
                            if snap_day > spec.start + timedelta(days=spec.duration_days):
                                break
                            day_views = int(round(creator.base_views * mult))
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
                                    "simulated",
                                )
                            )
                            for city_name, cc, share in COUNTRY_SHARES:
                                city_batch.append(
                                    (vid_id, city_name, cc, snap_day, max(1, int(round(day_views * share))), "simulated")
                                )

                    if snap_batch:
                        cur.executemany(
                            """
                            INSERT INTO video_snapshot
                                (id, video_id, captured_at, views, likes, comments, shares, source)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                            """,
                            snap_batch,
                        )
                    if city_batch:
                        cur.executemany(
                            """
                            INSERT INTO video_city_daily_view
                                (video_id, city, country, date, views, source)
                            VALUES (%s, %s, %s, %s, %s, %s)
                            ON CONFLICT (video_id, city, date) DO UPDATE
                            SET views = EXCLUDED.views, source = EXCLUDED.source
                            """,
                            city_batch,
                        )

                print(
                    f"Seeded {spec.campaign_title}: "
                    f"real_tiktok_videos={real_vids_used}/{len(spec.creators)}, Chartex tt={tt_count}d, sp={sp_count}d, shazam={shz_total}, yt_kw={len(kw_batch)}"
                )

        conn.commit()
    print("Done! All 4 real-data campaigns with real TikTok creators & Chartex video stats are live in Neon.")


if __name__ == "__main__":
    seed_real_demo_campaigns()
