"""Contract tests verifying Job 3 outputs against Job 2's Prisma schema and Job 4's chatbot JSON contract."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from lift_lab.adapters.chart_source import ChartStreamSource
from lift_lab.db.writer import DatabaseWriter
from lift_lab.jobs.demo_dataset import DATA_END, analyse_demo_campaign, build_demo_dataset
from lift_lab.jobs.export_summary import build_campaign_summary
from lift_lab.jobs.seed_demo import write_dataset

VALID_SOURCES = {"kworb", "chartex", "tiktok", "simulated"}
VALID_METRICS = {"influencers_joined", "campaign_views", "sound_creates", "extra_streams"}
VALID_STATUSES = {"not_started", "in_progress", "completed"}
VALID_SITUATIONS = {"boost", "stop_change", "scale", "cut"}
VALID_KINDS = {"intermediate", "final"}
VALID_TIMINGS = {"followed", "came_first", "no_change", None}


def _assert_matches_campaign_summary_contract(summary: dict[str, Any]) -> None:
    required_keys = {
        "campaign",
        "targets",
        "waves",
        "lift",
        "verdict",
        "influencers",
        "sources",
    }
    assert required_keys.issubset(summary.keys())
    assert set(summary.keys()).issubset(required_keys | {"countryGeoLift"})
    campaign = summary["campaign"]
    assert set(campaign.keys()) == {"title", "song", "artist", "start", "durationDays", "timeElapsedRatio"}
    date.fromisoformat(campaign["start"])
    assert 0.0 <= campaign["timeElapsedRatio"] <= 1.0

    assert len(summary["targets"]) == 4
    assert {t["metric"] for t in summary["targets"]} == VALID_METRICS
    for card in summary["targets"]:
        assert card["status"] in VALID_STATUSES
        assert card["current"]["source"] in VALID_SOURCES

    for wave in summary["waves"]:
        date.fromisoformat(wave["date"])
        assert wave["size"] >= 1.0
        assert wave["timing"] in VALID_TIMINGS

    lift = summary["lift"]
    assert lift is not None
    assert set(lift.keys()) == {"extraStreamsPerDay", "low", "high", "noClearEffect", "source"}
    assert lift["source"] in VALID_SOURCES
    assert isinstance(lift["extraStreamsPerDay"], int)

    verdict = summary["verdict"]
    assert verdict is not None
    assert set(verdict.keys()) == {"kind", "computedAt", "socialSize", "conversion", "situation", "recommendation"}
    assert verdict["kind"] in VALID_KINDS
    assert verdict["situation"] in VALID_SITUATIONS

    assert set(summary["influencers"].keys()) == {"joined", "invited", "videos"}
    assert set(summary["sources"]).issubset(VALID_SOURCES)

    if "countryGeoLift" in summary:
        assert len(summary["countryGeoLift"]) == 4
        assert {r["countryCode"] for r in summary["countryGeoLift"]} == {"RO", "GB", "IT", "ES"}
        for item in summary["countryGeoLift"]:
            assert set(item.keys()) == {
                "country",
                "countryCode",
                "tiktokViewsShare",
                "totalTiktokViews",
                "totalKeywordSearches",
                "topKeywords",
                "spotifyExtraPerDay",
                "youtubeExtraPerDay",
                "extraStreamsPerDay",
                "low",
                "high",
                "liftPercent",
                "isConverting",
                "anomalyDays",
                "method",
                "source",
            }
            assert item["source"] in VALID_SOURCES
            assert 0.0 <= item["tiktokViewsShare"] <= 1.0


def test_demo_dataset_dates_and_verdicts_ready_for_hackathon():
    assert DATA_END == date(2026, 12, 12)
    dataset = build_demo_dataset()
    assert len(dataset.campaigns) == 4

    finished, running, viral, pilot = dataset.campaigns
    for c, expected in [(viral, "stop_change"), (pilot, "cut")]:
        result = analyse_demo_campaign(dataset, c)
        assert result.lift.no_clear_effect
        assert result.verdict.situation == expected
        assert all(t == "no_change" for t in result.timings.values())
    assert finished.is_finished is True
    assert finished.end < DATA_END
    assert running.is_finished is False
    assert running.start < DATA_END < running.end

    fin_result = analyse_demo_campaign(dataset, finished)
    mid_result = analyse_demo_campaign(dataset, finished, cutoff=finished.midpoint)
    run_result = analyse_demo_campaign(dataset, running)

    assert fin_result.verdict.situation == "scale"
    assert mid_result.lift.no_clear_effect is False
    assert run_result.verdict.situation == "boost"
    assert all(t == "followed" for t in fin_result.timings.values())
    assert all(t == "followed" for t in run_result.timings.values())


def test_sample_json_and_exported_summaries_match_typescript_contract():
    sample_path = Path(__file__).resolve().parents[1] / "samples" / "campaign_summary.sample.json"
    sample = json.loads(sample_path.read_text(encoding="utf-8"))
    _assert_matches_campaign_summary_contract(sample)

    dataset = build_demo_dataset()
    for campaign in dataset.campaigns:
        result = analyse_demo_campaign(dataset, campaign)
        summary = build_campaign_summary(dataset, campaign, result)
        _assert_matches_campaign_summary_contract(summary)


class _RecordingCursor:
    def __init__(self, statements: list[tuple[str, tuple[Any, ...]]]) -> None:
        self._statements = statements
        self._last_returning_id = "sim_returned_id"

    def __enter__(self) -> "_RecordingCursor":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        assert sql.count("%s") == len(params), f"Placeholder mismatch in SQL: {sql}"
        self._statements.append((sql, params))
        if "RETURNING id" in sql and params:
            self._last_returning_id = str(params[0])

    def executemany(self, sql: str, seq_of_params: Iterable[tuple[Any, ...]]) -> None:
        for params in seq_of_params:
            assert sql.count("%s") == len(params), f"Placeholder mismatch in SQL: {sql}"
            self._statements.append((sql, params))

    def fetchone(self) -> tuple[str]:
        return (self._last_returning_id,)


class _RecordingConnection:
    def __init__(self) -> None:
        self.statements: list[tuple[str, tuple[Any, ...]]] = []

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        assert sql.count("%s") == len(params), f"Placeholder mismatch in SQL: {sql}"
        self.statements.append((sql, params))

    def cursor(self) -> _RecordingCursor:
        return _RecordingCursor(self.statements)


def test_write_dataset_executes_valid_parameterized_sql_for_both_verdict_kinds():
    dataset = build_demo_dataset()
    results = {c.id: analyse_demo_campaign(dataset, c) for c in dataset.campaigns}
    midpoints = {
        c.id: analyse_demo_campaign(dataset, c, cutoff=c.midpoint)
        for c in dataset.campaigns
        if c.is_finished
    }
    conn = _RecordingConnection()
    writer = DatabaseWriter(conn)  # type: ignore[arg-type]
    write_dataset(writer, dataset, results, midpoint_results=midpoints)

    verdict_inserts = [params for sql, params in conn.statements if sql.startswith("INSERT INTO verdict")]
    assert len(verdict_inserts) == 7
    demo_days = [p for sql, p in conn.statements if sql.startswith("INSERT INTO simulated_country_day")]
    assert len(demo_days) == sum(len(rows) for rows in dataset.city_rows.values())
    assert len({(p[0], p[2], p[3]) for p in demo_days}) == len(demo_days)
    kinds_by_campaign = {(p[1], p[3]) for p in verdict_inserts}
    finished_id, running_id = dataset.campaigns[0].id, dataset.campaigns[1].id
    assert (finished_id, "intermediate") in kinds_by_campaign
    assert (finished_id, "final") in kinds_by_campaign
    assert (running_id, "intermediate") in kinds_by_campaign


def test_chart_stream_source_reads_cached_csv_without_network(tmp_path: Path):
    csv_file = tmp_path / "ro_hit.csv"
    csv_file.write_text(
        "date,streams,rank\n2026-11-01,24500,14\n2026-11-02,0,\n2026-11-03,26100,11\n",
        encoding="utf-8",
    )
    adapter = ChartStreamSource(cache_dir=tmp_path)
    rows = adapter.fetch_daily_streams("ro_hit", date(2026, 11, 1), date(2026, 11, 5))
    # Zero/off-chart row on 2026-11-02 is omitted, never returned as zero.
    assert [(r.day, r.streams, r.rank, r.source) for r in rows] == [
        (date(2026, 11, 1), 24500, 14, "kworb"),
        (date(2026, 11, 3), 26100, 11, "kworb"),
    ]
