import assert from "node:assert/strict";
import { test } from "node:test";
import { assessCampaign, DAY, measureMarket, windowFor, type Observation } from "../lib/ml/measurement";

const start = Date.parse("2026-12-01");
const date = (d: number) => new Date(start + d * DAY);
const window = windowFor(date(0), 7, date(11));

function rows(extra = 2000): Observation[] {
  return ["song", "a", "b", "c", "d"].flatMap(songId => Array.from({ length: 22 }, (_, i) => ({
    songId, countryCode: "RO", date: date(i - 14),
    spotifyStreams: 10000 + (songId === "song" && i >= 14 ? extra : 0), spotifyRank: 10,
    youtubeRank: 1, youtubeViews: 600_000, youtubeWindowDays: 2,
  })));
}
function analyze(data = rows(), exclude: string[] = []) {
  return measureMarket(data, "song", window, [], new Set(exclude));
}
const video = (day: number, views: number) => ({ postedAt: date(day), snapshots: [{ capturedAt: date(6), views }] });

test("one-week campaign excludes day eight and unverified or multi-day YouTube totals", () => {
  const result = analyze();
  assert.equal(result.summary?.observedDays, 7);
  assert.equal(result.summary?.extraStreamsPerDay, 2000);
  assert.equal(result.total, 14000);
  assert.equal(result.points.at(-1)?.date, "2026-12-07");
  assert.ok(result.points.every(p => p.youtubeViews === null && p.keywordSearches === null && p.tiktokViews === null));
  assert.equal(result.points[0].youtubeSnapshot?.windowDays, 2);
  assert.equal(result.summary?.youtubeExtraPerDay, null);
  assert.equal(result.summary?.totalTiktokViews, null);
  assert.equal(result.summary?.tiktokViewsShare, null);
  assert.deepEqual(result.summary?.topKeywords, []);
});

test("no chart after launch never produces a zero lift or Cut", () => {
  const result = analyze(rows().filter(r => r.date < date(0)));
  const report = assessCampaign(result, [], window);
  assert.equal(report.status, "waiting_for_charts");
  assert.equal(result.total, null);
  assert.equal(report.situation, null);
  assert.equal(report.views, null);
});

test("a missing pre-period, overlapping campaigns or too few matched days withhold the estimate", () => {
  assert.equal(analyze(rows().filter(r => r.date >= date(-4))).status, "insufficient_history");
  assert.equal(analyze(rows(), ["a", "b"]).status, "insufficient_controls");
  assert.equal(analyze(rows().filter(r => r.songId !== "c" || r.date < date(0))).status, "insufficient_controls");
  const gap = analyze(rows().filter(r => r.songId !== "song" || r.date.getTime() !== date(2).getTime()));
  assert.equal(gap.total, 12_000);
  assert.equal(gap.summary?.observedDays, 6);
  assert.equal(assessCampaign(gap, [video(0, 500)], window).situation, null);
});

test("chart spikes cannot create posts and a late post cannot explain a prior rise", () => {
  const result = analyze();
  const absent = assessCampaign(result, [], window);
  assert.equal(absent.status, "waiting_for_social");
  assert.deepEqual(absent.waves, []);
  const late = assessCampaign(result, [video(3, 500_000)], window);
  assert.equal(late.waves[0].timing, "came_first");
  assert.equal(late.status, "timing_unclear");
  assert.equal(late.situation, null);
});

test("ignore out-of-window posts and snapshots, use latest cumulative count only", () => {
  const clip = video(0, 30_000);
  clip.snapshots.push({ capturedAt: date(1), views: 10_000 }, { capturedAt: date(7), views: 500_000 });
  const result = assessCampaign(analyze(), [clip, video(-1, 200_000), video(7, 300_000)], window);
  assert.equal(result.views, 30_000);
  assert.equal(result.waves.length, 1);
  assert.equal(result.situation, "boost");
  assert.equal(assessCampaign(analyze(), [{ postedAt: date(1), snapshots: [] }], window).situation, null);
});

test("same-day views are visible before a chart is published", () => {
  const active = windowFor(date(0), 7, new Date(start + DAY / 2));
  const result = measureMarket(rows(), "song", active, [], new Set());
  const clip = { postedAt: date(0), snapshots: [{ capturedAt: date(0), views: 100 }] };
  const report = assessCampaign(result, [clip], active);
  assert.equal(report.views, 100);
  assert.equal(report.status, "waiting_for_charts");
  assert.equal(report.situation, null);
});

test("all four decisions require social evidence and an observable timing window", () => {
  for (const [extra, reach, expected] of [
    [2000, 150000, "scale"], [2000, 30000, "boost"], [0, 150000, "stop_change"], [0, 30000, "cut"],
  ] as const) {
    const report = assessCampaign(analyze(rows(extra)), [video(0, reach)], window);
    assert.equal(report.situation, expected);
    assert.equal(report.status, "ready");
  }
});
