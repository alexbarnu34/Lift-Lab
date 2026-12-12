import type { CountryDailyPoint, CountryLiftSummary } from "../contracts";
import { COUNTRY_NAMES } from "./gbrEvaluator";
import { iso, type CountryResult } from "./measurement";

// Countries abroad in the chart-demo campaigns have no public daily chart rows for a Romanian song, so the
// seed job writes a SIMULATED panel (simulated_country_day). The analysis still estimates the counterfactual
// itself, from the panel's own pre-campaign days only; it never reads the simulator's planted numbers.
// HACKATHON SHORTCUT: replace with Spotify for Artists country streams once a label connects its account.
export const SIMULATED_METHOD = "pre_period_weekday_level";
const RESAMPLES = 500;
// Without control songs a common shock (a holiday, a playlist change) looks like lift, so a country counts
// as converting only when the whole range is above zero AND the lift clears the panel's day-to-day noise.
export const MIN_LIFT_PERCENT = 8;

export interface SimulatedPanelDay {
  countryCode: string;
  date: Date;
  streams: number;
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

/** Pre-campaign level times the weekday's usual ratio to it: what the country plays without the campaign. */
function counterfactual(pre: { t: number; streams: number }[]) {
  const level = mean(pre.map((d) => d.streams));
  const ratio = new Map<number, number>();
  for (let wd = 0; wd < 7; wd++) {
    const same = pre.filter((d) => new Date(d.t).getUTCDay() === wd).map((d) => d.streams);
    // Halfway to 1: two weeks give only two samples per weekday.
    ratio.set(wd, same.length ? 0.5 + 0.5 * (mean(same) / level) : 1);
  }
  return (t: number) => level * ratio.get(new Date(t).getUTCDay())!;
}

export function measureSimulatedMarket(
  rows: SimulatedPanelDay[], countryCode: string, window: { start: number; until: number },
): CountryResult {
  const days = rows
    .filter((r) => r.countryCode === countryCode && r.date.getTime() < window.until)
    .map((r) => ({ t: r.date.getTime(), streams: r.streams }))
    .sort((a, b) => a.t - b.t);
  const pre = days.filter((d) => d.t < window.start);
  const post = days.filter((d) => d.t >= window.start);
  const base = (cf: ((t: number) => number) | null): CountryDailyPoint[] => days.map((d) => ({
    date: iso(d.t), spotifyStreams: d.streams, spotifyRank: null, youtubeViews: null, youtubeRank: null,
    tiktokViewsShare: null, tiktokViews: null, keywordSearches: null,
    counterfactualStreams: cf ? cf(d.t) : null,
    predictedExtraStreams: cf && d.t >= window.start ? d.streams - cf(d.t) : null,
    isAnomaly: false, source: "simulated",
  }));
  if (pre.length < 10 || post.length < 3) return { status: "insufficient_history", points: base(null), gaps: new Map(), total: null };

  const cf = counterfactual(pre);
  const extraOf = (p: typeof pre, q: typeof post) => { const c = counterfactual(p); return mean(q.map((d) => d.streams - c(d.t))); };
  const point = mean(post.map((d) => d.streams - cf(d.t)));
  let seed = 42;
  const pick = <T,>(a: T[]) => a.map(() => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return a[Math.floor((seed / 4294967296) * a.length)]; });
  const draws = Array.from({ length: RESAMPLES }, () => extraOf(pick(pre), pick(post))).sort((a, b) => a - b);
  const low = Math.floor(Math.min(point, draws[Math.floor(RESAMPLES * 0.025)]));
  const high = Math.ceil(Math.max(point, draws[Math.floor(RESAMPLES * 0.975) - 1]));
  const baseline = mean(post.map((d) => cf(d.t)));
  const gaps = new Map(days.map((d) => [d.t, Math.log(d.streams / cf(d.t))]));
  const extra = Math.round(point);
  const liftPercent = Number((100 * point / baseline).toFixed(1));
  const summary: CountryLiftSummary = {
    countryCode, country: COUNTRY_NAMES[countryCode] ?? countryCode, controlIds: [], observedDays: post.length,
    tiktokViewsShare: null, totalTiktokViews: null, totalKeywordSearches: null, topKeywords: [], keywordSource: null,
    spotifyExtraPerDay: extra, youtubeExtraPerDay: null, extraStreamsPerDay: extra, low, high,
    liftPercent, isConverting: low > 0 && liftPercent >= MIN_LIFT_PERCENT,
    anomalyDays: 0, method: SIMULATED_METHOD, source: "simulated",
  };
  return { status: "ready", points: base(cf), gaps, total: Math.round(point * post.length), summary };
}

