"""Plant a known lift with the simulator and check the analysis gets it back (definition of done)."""
from datetime import date, timedelta

from lift_lab.adapters.simulated import PlantedLift, SimulatedStreamSource
from lift_lab.analysis.anomalies import AnomalyResult, group_into_waves
from lift_lab.analysis.lift import LiftResult, estimate_lift
from lift_lab.analysis.series import to_series
from lift_lab.analysis.timing import check_timing
from lift_lab.analysis.verdict import classify_situation

START = date(2026, 1, 1)
CAMPAIGN_START = START + timedelta(days=28)  # whole weeks before and after cancel the weekday pattern
END = START + timedelta(days=55)
BASELINE = 10_000.0
CONTROLS = {"c1": 8_000.0, "c2": 12_000.0, "c3": 5_000.0, "c4": 9_000.0}


def _estimate(relative_lift: float, seed: int) -> LiftResult:
    lifts = {"song": PlantedLift(CAMPAIGN_START, relative_lift)}
    source = SimulatedStreamSource({"song": BASELINE, **CONTROLS}, lifts, seed=seed)
    song = to_series(source.fetch_daily_streams("song", START, END))
    controls = [to_series(source.fetch_daily_streams(key, START, END)) for key in CONTROLS]
    return estimate_lift(song, controls, CAMPAIGN_START, n_boot=1000, seed=0)


def test_recovers_planted_twenty_percent_lift():
    result = _estimate(0.20, seed=1)
    true_extra = 0.20 * BASELINE
    print(f"true {true_extra:.0f}, estimated {result.extra_streams_per_day:.0f}, range [{result.low:.0f}, {result.high:.0f}]")
    assert result.low <= true_extra <= result.high
    assert result.no_clear_effect is False


def test_no_lift_range_includes_zero():
    result = _estimate(0.0, seed=1)
    assert result.low <= 0 <= result.high
    assert result.no_clear_effect is True


def test_classify_situation_covers_four_cases():
    converting = LiftResult(2000, 1500, 2500, False)
    flat = LiftResult(10, -300, 300, True)
    assert classify_situation(True, converting) == "scale"
    assert classify_situation(False, converting) == "boost"
    assert classify_situation(True, flat) == "stop_change"
    assert classify_situation(False, flat) == "cut"


def _streams(values_by_offset: dict[int, int]):
    source_day = date(2026, 3, 10)
    rows = {source_day + timedelta(days=o): v for o, v in values_by_offset.items()}
    from lift_lab.ports import DailyStreamRow
    return source_day, to_series([DailyStreamRow("s", d, v, None, "simulated") for d, v in rows.items()])


def test_check_timing_three_results():
    offsets = [-3, -2, -1, 1, 2, 3]
    day, up_after = _streams(dict(zip(offsets, [100, 100, 100, 150, 150, 150])))
    assert check_timing(up_after, day) == "followed"
    day, up_before = _streams(dict(zip(offsets, [150, 150, 150, 100, 100, 100])))
    assert check_timing(up_before, day) == "came_first"
    day, flat = _streams(dict(zip(offsets, [100] * 6)))
    assert check_timing(flat, day) == "no_change"


def test_group_into_waves_merges_neighbouring_days():
    anomalies = [
        AnomalyResult("a", date(2026, 3, 1), 5.0),
        AnomalyResult("b", date(2026, 3, 2), 4.0),
        AnomalyResult("c", date(2026, 3, 9), 6.0),
    ]
    waves = group_into_waves(anomalies, window_days=2)
    assert [(w.day, w.size) for w in waves] == [(date(2026, 3, 1), 2.0), (date(2026, 3, 9), 1.0)]
