"""Entry point: seed the demo database with SIMULATED data (MVP-14).

    python -m lift_lab.jobs.seed_demo            # writes to DIRECT_URL, else DATABASE_URL (use an empty database)
    python -m lift_lab.jobs.seed_demo --dry-run  # whole pipeline in memory, prints a summary, no database
"""
from __future__ import annotations

import argparse

from lift_lab.db.writer import DatabaseWriter, connect
from lift_lab.jobs.demo_dataset import DemoDataset, analyse_demo_campaign, build_demo_dataset
from lift_lab.jobs.run_analysis import AnalysisResult, save_analysis

# TODO(Job2): replace with a hash made by the app's own hashing (same algorithm and parameters), so the demo login works.
PLACEHOLDER_PASSWORD_HASH = "TODO-job2-hash-of-demo-password"


def write_dataset(writer: DatabaseWriter, dataset: DemoDataset, results: dict[str, AnalysisResult]) -> None:
    writer.insert_label_user("demo@liftlab.test", PLACEHOLDER_PASSWORD_HASH, "Global Records (demo)", dataset.label_user_id)
    for song in dataset.songs:
        writer.insert_song(song.title, song.artist, id=song.id)
        writer.insert_daily_streams(song.id, dataset.stream_rows[song.id])
        writer.insert_sound_usage(song.id, dataset.usage_rows[song.id])
    for person in dataset.influencers:
        writer.insert_influencer(person.email, person.display_name, person.tiktok_open_id, id=person.id)
    video_ids = {v.tiktok_video_id: v.id for v in dataset.videos}
    for campaign in dataset.campaigns:
        writer.insert_campaign(dataset.label_user_id, campaign.song_id, campaign.title, campaign.hashtag,
                               campaign.start, campaign.duration_days, True, id=campaign.id)
        for metric, goal in campaign.targets:
            writer.insert_target(campaign.id, metric, goal)
        for song_id in dataset.control_song_ids:
            writer.insert_control_song(campaign.id, song_id, "Simulated song with a similar baseline")
        for invite in (i for i in dataset.invites if i.campaign_id == campaign.id):
            writer.insert_campaign_influencer(invite.campaign_id, invite.influencer_id, invite.status,
                                              invite.token, invite.invited_at, invite.joined_at)
        for video in dataset.campaign_videos(campaign.id):
            writer.insert_video(video.tiktok_video_id, video.influencer_id, campaign.id, video.posted_at,
                                video.share_url, video.description, "hashtag", "simulated", id=video.id)
            writer.insert_snapshots(video.id, dataset.snapshots[video.tiktok_video_id])
        kind = "final" if campaign.is_finished else "intermediate"
        save_analysis(writer, campaign.id, video_ids, results[campaign.id], kind)


def format_summary(dataset: DemoDataset, results: dict[str, AnalysisResult]) -> str:
    lines = ["Lift Lab demo seed (source = simulated, seed fixed)",
             f"songs: {len(dataset.songs)} ({len(dataset.control_song_ids)} control), "
             f"stream rows: {sum(len(r) for r in dataset.stream_rows.values())}, "
             f"influencers: {len(dataset.influencers)}, videos: {len(dataset.videos)}"]
    for campaign in dataset.campaigns:
        result = results[campaign.id]
        lift = result.lift
        lines.append(
            f"- {campaign.title}: planted +{campaign.planted_lift.relative_lift:.0%} | estimated "
            f"{lift.extra_streams_per_day:.0f} extra streams/day (range {lift.low:.0f} to {lift.high:.0f}, "
            f"no_clear_effect={lift.no_clear_effect}) | waves: {len(result.waves)} "
            f"timings: {sorted(result.timings.values())} | situation: {result.verdict.situation}")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed the demo database with simulated data")
    parser.add_argument("--dry-run", action="store_true", help="run in memory, no database")
    args = parser.parse_args()
    dataset = build_demo_dataset()
    results = {c.id: analyse_demo_campaign(dataset, c) for c in dataset.campaigns}
    print(format_summary(dataset, results))
    if args.dry_run:
        print("Dry run: nothing written.")
        return
    with connect() as connection:  # commits on success, rolls back on error
        write_dataset(DatabaseWriter(connection), dataset, results)
    print("Seeded the database.")


if __name__ == "__main__":
    main()
