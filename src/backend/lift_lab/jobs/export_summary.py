"""Builds the chatbot summary (TypeScript type CampaignSummaryForAI in src/dashboard/lib/contracts.ts).

    python -m lift_lab.jobs.export_summary --dry-run [--campaign finished|running]   # prints JSON, no database

The chatbot only gets stored results: it never computes numbers.
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from typing import Any

from lift_lab.jobs.demo_dataset import DATA_END, CampaignRecord, DemoDataset, analyse_demo_campaign, build_demo_dataset
from lift_lab.jobs.run_analysis import AnalysisResult


def build_campaign_summary(dataset: DemoDataset, campaign: CampaignRecord, result: AnalysisResult) -> dict[str, Any]:
    source = "simulated"
    elapsed = _elapsed_ratio(campaign)
    lift = {"extraStreamsPerDay": result.lift.extra_streams_per_day, "low": result.lift.low,
            "high": result.lift.high, "noClearEffect": result.lift.no_clear_effect, "source": source}
    kind = "final" if campaign.is_finished else "intermediate"
    joined = sum(1 for i in dataset.invites if i.campaign_id == campaign.id and i.status == "joined")
    invited = sum(1 for i in dataset.invites if i.campaign_id == campaign.id and i.status == "invited")
    return {
        "campaign": {"title": campaign.title, "song": dataset.song(campaign.song_id).title,
                     "artist": dataset.song(campaign.song_id).artist, "start": campaign.start.isoformat(),
                     "durationDays": campaign.duration_days, "timeElapsedRatio": elapsed},
        "targets": _target_cards(dataset, campaign, result, joined),
        "waves": [{"date": w.day.isoformat(), "size": w.size, "timing": result.timings.get(w.day)} for w in result.waves],
        "lift": lift,
        "verdict": {"kind": kind, "computedAt": datetime.combine(DATA_END, datetime.min.time()).isoformat(),
                    "socialSize": result.verdict.social_size, "conversion": lift,
                    "situation": result.verdict.situation, "recommendation": result.verdict.reason},
        "influencers": {"joined": joined, "invited": invited, "videos": len(dataset.campaign_videos(campaign.id))},
        "sources": [source],
    }


def _elapsed_ratio(campaign: CampaignRecord) -> float:
    elapsed = (min(DATA_END, campaign.end) - campaign.start).days / campaign.duration_days
    return round(max(0.0, min(1.0, elapsed)), 3)


def _target_cards(dataset: DemoDataset, campaign: CampaignRecord, result: AnalysisResult, joined: int) -> list[dict]:
    days_running = max(0, (campaign.analysis_end - campaign.start).days)
    creates = sum(r.creates for r in dataset.usage_rows[campaign.song_id]
                  if campaign.start <= r.day <= campaign.analysis_end and r.platform == "tiktok")
    current = {"influencers_joined": joined, "campaign_views": result.total_views, "sound_creates": creates,
               "extra_streams": round(result.lift.extra_streams_per_day * days_running)}
    return [{"metric": metric, "goal": goal, "current": {"value": current[metric], "source": "simulated"},
             "status": _status(current[metric], goal)} for metric, goal in campaign.targets]


def _status(current: float, goal: float) -> str:
    # Mirrors the TypeScript rule in the dashboard (calculated, never stored); keep the two in step.
    if current <= 0:
        return "not_started"
    return "completed" if current >= goal else "in_progress"


def main() -> None:
    parser = argparse.ArgumentParser(description="Print the chatbot summary of a campaign as JSON")
    parser.add_argument("--dry-run", action="store_true", help="use the in-memory simulated demo, no database")
    parser.add_argument("--campaign-id", help="campaign to read from the database")
    parser.add_argument("--campaign", choices=["finished", "running"], default="finished")
    args = parser.parse_args()
    if not args.dry_run:
        # TODO(Job3): read stored lift, waves, timing checks, verdict and targets for --campaign-id from the database.
        raise NotImplementedError("TODO(Job3): database read side; use --dry-run for now")
    dataset = build_demo_dataset()
    campaign = next(c for c in dataset.campaigns if c.is_finished == (args.campaign == "finished"))
    summary = build_campaign_summary(dataset, campaign, analyse_demo_campaign(dataset, campaign))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
