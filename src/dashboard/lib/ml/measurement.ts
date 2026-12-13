import type { AnalysisStatus, CountryDailyPoint, CountryLiftSummary, DataSource, Situation, TimingResult } from "../contracts";
import { buildChartFeatures, COUNTRY_NAMES, isAnomalyLogJump, predictDailyLogDelta, TRAINED_THROUGH } from "./gbrEvaluator";

export const DAY = 86_400_000;
export const PRE_DAYS = 14;
export const METHOD = "spotify_matched_log_gap_v2";
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

export interface Observation {
  songId: string;
  countryCode: string;
  date: Date;
  spotifyStreams: number | null;
  spotifyRank: number | null;
  source?: DataSource;
  youtubeViews: number | null;
  youtubeRank: number | null;
  youtubeWindowDays: number | null;
}

type Series = Map<number, number>;
type Window = { start: number; end: number; until: number; socialUntil: number };
export function windowFor(start: Date, durationDays: number, now: Date): Window {
  const end = start.getTime() + durationDays * DAY;
  return { start: start.getTime(), end, until: Math.min(end, Math.floor(now.getTime() / DAY) * DAY),
    socialUntil: Math.min(end, now.getTime() + 1) };
}

// Resample short blocks from BOTH periods. The range describes variation conditional on the controls.
function range(before: number[], after: { actual: number; market: number }[]) {
  let seed = 42;
  function sample<T>(rows: T[]) {
    const picked: T[] = [];
    const block = Math.min(3, Math.floor(Math.sqrt(rows.length)));
    while (picked.length < rows.length) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const start = Math.floor((seed / 4294967296) * rows.length);
      for (let i = 0; i < block && picked.length < rows.length; i++) picked.push(rows[(start + i) % rows.length]);
    }
    return picked;
  }
  const estimate = (base: number, days: typeof after) =>
    mean(days.map(({ actual, market }) => actual - Math.exp(base + market)));
  const point = estimate(mean(before), after);
  const draws = Array.from({ length: 500 }, () => estimate(mean(sample(before)), sample(after))).sort((a, b) => a - b);
  return { point, low: Math.floor(Math.min(point, draws[12])), high: Math.ceil(Math.max(point, draws[487])) };
}

function selectControls(target: Series, series: Map<string, Series>, start: number, excluded: Set<string>) {
  const pre = [...target.keys()].filter(t => t < start);
  const candidates = [];
  for (const [id, values] of series) {
    if (values === target || excluded.has(id)) continue;
    const common = pre.filter(t => values.has(t));
    if (common.length < 10) continue;
    const gap = common.map(t => target.get(t)! - values.get(t)!);
    const level = mean(gap);
    const shape = Math.sqrt(mean(gap.map(x => (x - level) ** 2)));
    const half = Math.floor(gap.length / 2);
    const drift = Math.abs(mean(gap.slice(0, half)) - mean(gap.slice(half)));
    if (Math.abs(level) > Math.log(3) || drift > Math.log(1.35)) continue;
    const score = shape + drift + 0.25 * Math.abs(level) + (pre.length - common.length) * 0.04;
    candidates.push({ id, values, score });
  }
  return candidates.sort((a, b) => a.score - b.score || a.id.localeCompare(b.id)).slice(0, 4);
}

export type CountryResult = {
  status: AnalysisStatus;
  points: CountryDailyPoint[];
  summary?: CountryLiftSummary;
  gaps: Series;
  total: number | null;
};

export function measureMarket(
  rows: Observation[], songId: string, window: Window, keywords: string[], excluded: Set<string>,
): CountryResult {
  const { start, until } = window;
  const series = new Map<string, Series>();
  const history: Observation[] = [];
  for (const r of rows) {
    const t = r.date.getTime();
    if (t < start - PRE_DAYS * DAY || t >= until) continue;
    if (r.songId === songId) history.push(r);
    if (!r.spotifyStreams || r.spotifyStreams <= 0) continue;
    if (!series.has(r.songId)) series.set(r.songId, new Map());
    series.get(r.songId)!.set(t, Math.log(r.spotifyStreams));
  }
  history.sort((a, b) => a.date.getTime() - b.date.getTime());
  const target = series.get(songId) ?? new Map<number, number>();
  const ranks = new Map(history.map(r => [r.date.getTime(), r.spotifyRank]));
  const cc = history[0]?.countryCode;
  const points = history.map((r): CountryDailyPoint => {
    const t = r.date.getTime();
    const prev = target.get(t - DAY);
    const current = target.get(t);
    let isAnomaly = false;
    if (t >= start && iso(t) > TRAINED_THROUGH && prev !== undefined && current !== undefined) {
      const momentum = (n: number) => prev - (target.get(t - (n + 1) * DAY) ?? prev);
      const features = buildChartFeatures(prev, momentum(3), momentum(7), ranks.get(t - DAY) ?? null, r.date, cc);
      isAnomaly = isAnomalyLogJump(current - prev, predictDailyLogDelta(features));
    }
    return {
      date: iso(t), spotifyStreams: r.spotifyStreams, spotifyRank: r.spotifyRank,
      youtubeSnapshot: r.youtubeWindowDays && r.youtubeViews !== null
        ? { views: r.youtubeViews, rank: r.youtubeRank, windowDays: r.youtubeWindowDays } : undefined,
      youtubeViews: r.youtubeWindowDays === 1 ? r.youtubeViews : null,
      youtubeRank: r.youtubeWindowDays === 1 ? r.youtubeRank : null,
      tiktokViewsShare: null, tiktokViews: null, keywordSearches: null,
      counterfactualStreams: null, predictedExtraStreams: null, isAnomaly, source: r.source ?? "kworb",
    };
  });

  const gaps: Series = new Map();
  const pending = (status: AnalysisStatus): CountryResult => ({ points, status, gaps, total: null });
  const minPost = Math.max(3, Math.ceil((until - start) / DAY * 0.7));
  const post = [...target.keys()].filter(t => t >= start);
  if (post.length < minPost || !target.has(until - DAY)) return pending("waiting_for_charts");
  if (target.size - post.length < 10) return pending("insufficient_history");
  const controls = selectControls(target, series, start, excluded);
  if (controls.length < 3) return pending("insufficient_controls");

  const market = new Map<number, number>();
  for (const [t, log] of target) {
    const group = controls.map(c => c.values.get(t)).filter((v): v is number => v !== undefined);
    // Keep a fixed basket. Missing control days never change its composition.
    if (group.length !== controls.length) continue;
    market.set(t, mean(group));
    gaps.set(t, log - market.get(t)!);
  }
  const before = [...gaps].filter(([t]) => t < start).map(([, gap]) => gap);
  const after = post.filter(t => market.has(t)).map(t => ({ actual: Math.exp(target.get(t)!), market: market.get(t)! }));
  if (before.length < 10 || after.length < minPost || !market.has(until - DAY)) return pending("insufficient_controls");

  const base = mean(before);
  const { point, low, high } = range(before, after);
  const baseline = mean(after.map(d => Math.exp(base + d.market)));
  for (const p of points) {
    const daily = market.get(Date.parse(p.date));
    if (daily === undefined || p.spotifyStreams === null) continue;
    p.counterfactualStreams = Math.exp(base + daily);
    if (Date.parse(p.date) >= start) p.predictedExtraStreams = p.spotifyStreams - p.counterfactualStreams;
  }
  const extra = Math.round(point);
  return {
    status: "ready", points, gaps, total: Math.round(point * after.length),
    summary: {
      countryCode: cc, country: COUNTRY_NAMES[cc] ?? cc, controlIds: controls.map(c => c.id),
      observedDays: after.length, tiktokViewsShare: null, totalTiktokViews: null, totalKeywordSearches: null,
      topKeywords: keywords.slice(0, 5), keywordSource: keywords.length ? "youtube_autocomplete" : null,
      spotifyExtraPerDay: extra, youtubeExtraPerDay: null, extraStreamsPerDay: extra, low, high,
      liftPercent: Number((100 * point / baseline).toFixed(1)), isConverting: low > 0,
      anomalyDays: points.filter(p => p.isAnomaly).length, method: METHOD,
      source: history.filter(r => r.spotifyStreams && r.date.getTime() >= start && market.has(r.date.getTime()))
        .every(r => r.source === "spotify_charts") ? "spotify_charts" : "kworb",
    },
  };
}

type Clip = { postedAt: Date; snapshots: { capturedAt: Date; views: number }[] };
type Posting = { day: number; size: number; timing: TimingResult | null };

function timing(gaps: Series, day: number): TimingResult | null {
  const period = (offset: number) => {
    const values = [0, 1, 2].map(n => gaps.get(day + (offset + n) * DAY));
    return values.every(v => v !== undefined) ? mean(values) : null;
  };
  const earlier = period(-6), before = period(-3), after = period(1);
  if (before === null || after === null) return null;
  const threshold = Math.log(1.05);
  if (earlier !== null && before - earlier > threshold && after - before <= threshold) return "came_first";
  return after - before > threshold ? "followed" : "no_change";
}

// A posting wave is a day with linked posts. A chart spike alone cannot establish social timing.
export function assessCampaign(ro: CountryResult, videos: Clip[], window: Window) {
  const posts = new Map<number, number>();
  let total = 0;
  let incomplete = false;
  for (const v of videos) {
    const at = v.postedAt.getTime();
    if (at < window.start || at >= window.socialUntil) continue;
    const day = Math.floor(at / DAY) * DAY;
    posts.set(day, (posts.get(day) ?? 0) + 1);
    const latest = v.snapshots.filter(s => s.capturedAt >= v.postedAt && s.capturedAt.getTime() < window.socialUntil)
      .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())[0];
    if (!latest) incomplete = true;
    else total += latest.views;
  }
  const waves: Posting[] = [...posts].sort(([a],[b]) => a - b).map(([day, size]) => ({
    day, size, timing: ro.summary ? timing(ro.gaps, day) : null,
  }));
  const views = posts.size > 0 && !incomplete ? total : null;
  let status: AnalysisStatus = ro.status;
  let situation: Situation | null = null;
  if (ro.summary) {
    const converting = ro.summary.low > 0;
    if (views === null || views <= 0) status = "waiting_for_social";
    else if (!waves.some(w => w.timing !== null) || waves.some(w => w.day >= window.until) ||
        (converting && !waves.some(w => w.timing === "followed")) ||
        (!converting && waves.some(w => w.timing === "followed"))) status = "timing_unclear";
    else {
      const big = views >= 100_000;
      situation = converting ? (big ? "scale" : "boost") : (big ? "stop_change" : "cut");
    }
  }
  return { waves, views, status, situation };
}
