"""Builds the chatbot summary (TypeScript type CampaignSummaryForAI in src/dashboard/lib/contracts.ts).

    python -m lift_lab.jobs.export_summary --dry-run [--campaign finished|running] [--out PATH]
    python -m lift_lab.jobs.export_summary --campaign-id ID [--as-of YYYY-MM-DD] [--out PATH]

The chatbot only gets stored results: it never computes numbers.
"""
from __future__ import annotations

import argparse
import json
from datetime import date, datetime
from pathlib import Path
from typing import Any

from lift_lab.db.reader import DatabaseReader
from lift_lab.db.writer import connect
from lift_lab.jobs.demo_dataset import (
    DATA_END,
    CampaignRecord,
    DemoDataset,
    analyse_demo_campaign,
    build_demo_dataset,
)
from lift_lab.jobs.run_analysis import AnalysisResult


def build_campaign_summary(dataset: DemoDataset, campaign: CampaignRecord, result: AnalysisResult) -> dict[str, Any]:
    source = "simulated"
    elapsed = _elapsed_ratio(campaign)
    lift = {
        "extraStreamsPerDay": _clean_int_or_float(result.lift.extra_streams_per_day),
        "low": _clean_int_or_float(result.lift.low),
        "high": _clean_int_or_float(result.lift.high),
        "noClearEffect": result.lift.no_clear_effect,
        "source": source,
    }
    kind = "final" if campaign.is_finished else "intermediate"
    computed_day = campaign.end if campaign.is_finished else DATA_END
    joined = sum(1 for i in dataset.invites if i.campaign_id == campaign.id and i.status == "joined")
    invited = sum(1 for i in dataset.invites if i.campaign_id == campaign.id and i.status == "invited")
    summary: dict[str, Any] = {
        "campaign": {
            "title": campaign.title,
            "song": dataset.song(campaign.song_id).title,
            "artist": dataset.song(campaign.song_id).artist,
            "start": campaign.start.isoformat(),
            "durationDays": campaign.duration_days,
            "timeElapsedRatio": elapsed,
        },
        "targets": _target_cards(dataset, campaign, result, joined),
        "waves": [
            {"date": w.day.isoformat(), "size": w.size, "timing": result.timings.get(w.day)}
            for w in result.waves
        ],
        "lift": lift,
        "verdict": {
            "kind": kind,
            "computedAt": datetime.combine(computed_day, datetime.min.time()).isoformat(),
            "socialSize": result.verdict.social_size,
            "conversion": lift,
            "situation": result.verdict.situation,
            "recommendation": result.verdict.reason,
        },
        "influencers": {
            "joined": joined,
            "invited": invited,
            "videos": len(dataset.campaign_videos(campaign.id)),
        },
        "sources": [source],
    }
    if result.geolift is not None:
        summary["countryGeoLift"] = [
            {
                "country": c.city,
                "countryCode": c.country,
                "tiktokViewsShare": c.tiktok_views_share,
                "totalTiktokViews": c.total_tiktok_views,
                "totalKeywordSearches": max(10, round(c.total_tiktok_views * 0.04)),
                "topKeywords": [dataset.song(campaign.song_id).title],
                "spotifyExtraPerDay": _clean_int_or_float(c.extra_streams_per_day),
                "youtubeExtraPerDay": 0,
                "extraStreamsPerDay": _clean_int_or_float(c.extra_streams_per_day),
                "low": _clean_int_or_float(c.low),
                "high": _clean_int_or_float(c.high),
                "liftPercent": c.lift_percent,
                "isConverting": c.is_converting,
                "anomalyDays": c.anomaly_days,
                "method": c.method,
                "source": c.source,
            }
            for c in result.geolift.cities
        ]
    return summary


def _clean_int_or_float(value: float) -> int | float:
    return round(value) if float(value).is_integer() else value


def _elapsed_ratio(campaign: CampaignRecord) -> float:
    elapsed = (min(DATA_END, campaign.end) - campaign.start).days / campaign.duration_days
    return round(max(0.0, min(1.0, elapsed)), 3)


def _target_cards(
    dataset: DemoDataset, campaign: CampaignRecord, result: AnalysisResult, joined: int
) -> list[dict[str, Any]]:
    days_running = max(0, (campaign.analysis_end - campaign.start).days)
    creates = sum(
        r.creates
        for r in dataset.usage_rows[campaign.song_id]
        if campaign.start <= r.day <= campaign.analysis_end and r.platform == "tiktok"
    )
    current: dict[str, int | None] = {
        "influencers_joined": joined,
        "campaign_views": result.total_views,
        "sound_creates": creates,
        "extra_streams": round(result.lift.extra_streams_per_day * days_running),
    }
    return [
        {
            "metric": metric,
            "goal": goal,
            "current": {"value": current[metric], "source": "simulated"},
            "status": _status(goal, current[metric]),
        }
        for metric, goal in campaign.targets
    ]


def _status(goal: float, current: float | None) -> str:
    """Mirrors calculateTargetStatus in src/dashboard/lib/domain/targetStatus.ts."""
    if current is None:
        return "not_started"
    return "completed" if current >= goal else "in_progress"


def main() -> None:
    parser = argparse.ArgumentParser(description="Export the chatbot summary of a campaign as JSON")
    parser.add_argument("--dry-run", action="store_true", help="use the in-memory simulated demo, no database")
    parser.add_argument("--campaign-id", help="campaign id to read from Neon")
    parser.add_argument("--campaign", choices=["finished", "running"], default="finished")
    parser.add_argument("--as-of", type=date.fromisoformat, default=None, help="optional reference date (YYYY-MM-DD)")
    parser.add_argument("--out", type=Path, default=None, help="optional output JSON file path")
    args = parser.parse_args()

    if args.dry_run:
        dataset = build_demo_dataset()
        campaign = next(c for c in dataset.campaigns if c.is_finished == (args.campaign == "finished"))
        summary = build_campaign_summary(dataset, campaign, analyse_demo_campaign(dataset, campaign))
    else:
        if not args.campaign_id:
            parser.error("--campaign-id is required unless --dry-run is passed")
        with connect() as connection:
            summary = DatabaseReader(connection).read_stored_campaign_summary(
                args.campaign_id, reference_day=args.as_of
            )

    payload = json.dumps(summary, indent=2, ensure_ascii=False) + "\n"
    if args.out is not None:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(payload, encoding="utf-8")
    else:
        print(payload, end="")


if __name__ == "__main__":
    main()
