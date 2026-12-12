"""Entry point: seed the demo database with SIMULATED data (MVP-14).

    python -m lift_lab.jobs.seed_demo            # idempotently writes to DIRECT_URL (else DATABASE_URL)
    python -m lift_lab.jobs.seed_demo --dry-run  # whole pipeline in memory, prints a summary, no database
"""
from __future__ import annotations

import argparse
from dataclasses import replace
from datetime import datetime

from lift_lab.config import DEFAULT_DEMO_LABEL, read_demo_email, read_demo_password_hash
from lift_lab.db.writer import DatabaseWriter, connect
from lift_lab.jobs.demo_dataset import (
    DATA_END,
    DemoDataset,
    analyse_demo_campaign,
    build_demo_dataset,
)
from lift_lab.jobs.run_analysis import (
    AnalysisResult,
    save_analysis,
    save_attribution,
    save_geolift,
    save_lift_and_verdict,
    save_waves,
)


def write_dataset(
    writer: DatabaseWriter,
    dataset: DemoDataset,
    results: dict[str, AnalysisResult],
    midpoint_results: dict[str, AnalysisResult] | None = None,
    demo_email: str | None = None,
    password_hash: str | None = None,
) -> None:
    email = demo_email or read_demo_email()
    pwd_hash = password_hash or read_demo_password_hash()

    writer.clear_seeded_demo_rows(
        campaign_ids=[c.id for c in dataset.campaigns],
        hashtags=[c.hashtag for c in dataset.campaigns],
        song_ids=[s.id for s in dataset.songs],
    )
    owner_id = writer.upsert_label_user(email, pwd_hash, DEFAULT_DEMO_LABEL, id=dataset.label_user_id)

    for song in dataset.songs:
        writer.upsert_song(song.title, song.artist, id=song.id)
        writer.insert_daily_streams(song.id, dataset.stream_rows[song.id])
        writer.insert_sound_usage(song.id, dataset.usage_rows[song.id])

    influencer_id_map: dict[str, str] = {}
    for person in dataset.influencers:
        actual_id = writer.upsert_influencer(
            person.email, person.display_name, person.tiktok_open_id, id=person.id
        )
        influencer_id_map[person.id] = actual_id

    for campaign in dataset.campaigns:
        writer.insert_campaign(
            owner_id,
            campaign.song_id,
            campaign.title,
            campaign.hashtag,
            campaign.start,
            campaign.duration_days,
            True,
            id=campaign.id,
        )
        for metric, goal in campaign.targets:
            writer.insert_target(campaign.id, metric, goal)
        for control in dataset.campaign_controls(campaign.id):
            writer.insert_control_song(campaign.id, control.song_id, control.reason, is_weak=control.is_weak)
        for invite in (i for i in dataset.invites if i.campaign_id == campaign.id):
            writer.insert_campaign_influencer(
                invite.campaign_id,
                influencer_id_map[invite.influencer_id],
                invite.status,
                invite.token,
                invite.invited_at,
                invite.joined_at,
            )

        video_ids: dict[str, str] = {}
        for video in dataset.campaign_videos(campaign.id):
            stored_vid = writer.insert_video(
                video.tiktok_video_id,
                influencer_id_map[video.influencer_id],
                campaign.id,
                video.posted_at,
                video.share_url,
                video.description,
                "hashtag",
                "simulated",
                id=video.id,
            )
            video_ids[video.tiktok_video_id] = stored_vid
            writer.insert_snapshots(stored_vid, dataset.snapshots[video.tiktok_video_id])
            writer.insert_video_city_views(stored_vid, dataset.video_city_rows[video.tiktok_video_id])

        result = _with_stored_influencer_ids(results[campaign.id], influencer_id_map)

        if campaign.is_finished:
            save_waves(writer, campaign.id, video_ids, result)
            if midpoint_results and campaign.id in midpoint_results:
                mid_dt = datetime.combine(campaign.midpoint, datetime.min.time())
                save_lift_and_verdict(writer, campaign.id, midpoint_results[campaign.id], "intermediate", mid_dt)
            end_dt = datetime.combine(campaign.end, datetime.min.time())
            save_lift_and_verdict(writer, campaign.id, results[campaign.id], "final", end_dt)
            save_geolift(writer, campaign.id, result.geolift, computed_at=end_dt)
            save_attribution(writer, campaign.id, result.attribution, computed_at=end_dt)
        else:
            now_dt = datetime.combine(DATA_END, datetime.min.time())
            save_analysis(writer, campaign.id, video_ids, result, "intermediate", computed_at=now_dt)


def _with_stored_influencer_ids(result: AnalysisResult, id_map: dict[str, str]) -> AnalysisResult:
    # An influencer that already existed keeps its stored id, so the attribution rows must point at it.
    if not result.attribution:
        return result
    return replace(result, attribution=[replace(a, influencer_id=id_map[a.influencer_id]) for a in result.attribution])


def format_summary(dataset: DemoDataset, results: dict[str, AnalysisResult]) -> str:
    lines = [
        f"Lift Lab demo seed (source = simulated, seed fixed, demo today = {DATA_END.isoformat()})",
        f"songs: {len(dataset.songs)} ({len(dataset.control_song_ids)} control), "
        f"stream rows: {sum(len(r) for r in dataset.stream_rows.values())}, "
        f"influencers: {len(dataset.influencers)}, videos: {len(dataset.videos)}",
    ]
    for campaign in dataset.campaigns:
        result = results[campaign.id]
        lift = result.lift
        weak_count = sum(1 for c in dataset.campaign_controls(campaign.id) if c.is_weak)
        geolift_note = ""
        if result.geolift is not None:
            top_cities = [f"{c.city} (+{c.extra_streams_per_day:.0f}/d, +{c.lift_percent:.0f}%)" for c in result.geolift.cities[:3] if c.is_converting]
            geolift_note = f" | geo-lift ML ({result.geolift.total_panel_observations} city-days): {', '.join(top_cities)}"
        lines.append(
            f"- {campaign.title} [{campaign.id}]: estimated "
            f"{lift.extra_streams_per_day:.0f} extra streams/day (range {lift.low:.0f} to {lift.high:.0f}, "
            f"no_clear_effect={lift.no_clear_effect}) | views: {result.total_views:,} | "
            f"waves: {len(result.waves)} timings: {sorted(result.timings.values())} | "
            f"weak_controls: {weak_count} | situation: {result.verdict.situation}{geolift_note}"
        )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed the demo database with simulated data")
    parser.add_argument("--dry-run", action="store_true", help="run in memory, no database")
    parser.add_argument("--email", default=None, help="override demo label user email")
    parser.add_argument("--password-hash", default=None, help="override demo label user password hash")
    args = parser.parse_args()

    dataset = build_demo_dataset()
    results = {c.id: analyse_demo_campaign(dataset, c) for c in dataset.campaigns}
    midpoint_results = {
        c.id: analyse_demo_campaign(dataset, c, cutoff=c.midpoint)
        for c in dataset.campaigns
        if c.is_finished
    }
    print(format_summary(dataset, results))
    if args.dry_run:
        print("Dry run: nothing written.")
        return
    with connect() as connection:  # commits on success, rolls back on error
        write_dataset(
            DatabaseWriter(connection),
            dataset,
            results,
            midpoint_results=midpoint_results,
            demo_email=args.email,
            password_hash=args.password_hash,
        )
    print("Seeded the database.")


if __name__ == "__main__":
    main()
