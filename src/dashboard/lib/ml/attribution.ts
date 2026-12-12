import type {
  AttributionRole,
  DataSource,
  CampaignAttributionView,
  ConfidenceLevel,
  InfluencerAttribution,
  InfluencerCityReach,
  InfluencerConversion,
} from "../contracts";
import { conversionOf } from "../domain/conversion";
import { DAY } from "./measurement";

// Influencer attribution across countries (MVP-17, moved from cities to countries): every Country x Day's
// extra streams are credited to the influencers in proportion to their views in that country over the
// 2 days before. A country that did not convert credits nobody. Assumption: within one country and day a
// view converts the same whoever posted it. Output is a share of the lift with a range, never a stream count.

export const ATTRIBUTION_METHOD = "lagged_view_share_country_day";
/** Decision rule: name a leader only when they explain the most in at least 80% of the resamples. */
export const ATTRIBUTION_LEAD_THRESHOLD = 0.8;
const LAG_DAYS = 2;
const HELPED_SHARE = 0.1;
const RESAMPLES = 1000;
const TOP_COUNTRIES = 5;
/**
 * A country tells influencers apart when one of them holds most of its views AND clearly more than their
 * usual share: holding 60% of all views and 60% of Romania says nothing, 95% of Italy does.
 */
const MOSTLY_THEIRS = 0.5;
const ABOVE_USUAL_SHARE = 0.2;

export interface CountryDay {
  countryCode: string;
  day: number;      // UTC midnight, ms
  extra: number;    // real minus counterfactual streams that day
}

export interface InfluencerViews {
  influencerId: string;
  name: string;
  /** countryCode -> day (UTC midnight, ms) -> views */
  views: Map<string, Map<number, number>>;
}

function lagged(views: Map<number, number> | undefined, day: number): number {
  let sum = 0;
  for (let lag = 1; lag <= LAG_DAYS; lag++) sum += views?.get(day - lag * DAY) ?? 0;
  return sum;
}

/** Credit per influencer for a set of country-days. */
function credit(days: CountryDay[], people: InfluencerViews[]): number[] {
  const out = people.map(() => 0);
  for (const d of days) {
    if (d.extra <= 0) continue;
    const reach = people.map((p) => lagged(p.views.get(d.countryCode), d.day));
    const total = reach.reduce((a, b) => a + b, 0);
    if (total <= 0) continue;
    reach.forEach((r, i) => { out[i] += d.extra * (r / total); });
  }
  return out;
}

// Gains that never cleared the range cannot show high conversion, whoever brought them.
const capAtLow = (level: InfluencerConversion): InfluencerConversion =>
  level === "very_high" || level === "high" || level === "medium" ? "low" : level;

const shares = (credits: number[]) => {
  const total = credits.reduce((a, b) => a + b, 0);
  return credits.map((c) => (total > 0 ? c / total : 0));
};

function roleOf(share: number, isTop: boolean): AttributionRole {
  if (isTop) return "led";
  return share >= HELPED_SHARE ? "helped" : "little";
}

function confidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 0.8) return "high";
  if (confidence >= 0.5) return "medium";
  return "low";
}

/** R^2 of a country-day's extra streams on the influencers' lagged views there. */
function liftExplained(days: CountryDay[], people: InfluencerViews[]): number {
  const xs = days.map((d) => people.reduce((s, p) => s + lagged(p.views.get(d.countryCode), d.day), 0));
  const ys = days.map((d) => d.extra);
  if (xs.length < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0, syy = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
  return sxx > 0 && syy > 0 ? Math.max(0, Math.min(1, (sxy * sxy) / (sxx * syy))) : 0;
}

export function attributeCountryLift(
  days: CountryDay[],
  converting: Set<string>,
  measured: Set<string>,
  countryNames: Record<string, string>,
  people: InfluencerViews[],
  source: DataSource,
): CampaignAttributionView | null {
  if (people.length === 0) return null;
  // No country rose clearly: the small daily gains in charted countries are split instead, as weak evidence,
  // so the brief still shows every influencer with a range and a confidence, and names no leader.
  const clear = days.filter((d) => converting.has(d.countryCode));
  const basis = shares(credit(clear, people)).some((s) => s > 0) ? "converting" : "small_gains";
  const counted = basis === "converting" ? clear : days.filter((d) => measured.has(d.countryCode));
  const point = shares(credit(counted, people));
  if (point.every((s) => s === 0)) return null;

  // Bootstrap over campaign days: the same day for every country, so a resample keeps a day's countries together.
  const dayList = [...new Set(counted.map((d) => d.day))].sort((a, b) => a - b);
  let seed = 42;
  const draws: number[][] = [];
  for (let b = 0; b < RESAMPLES; b++) {
    const picked: CountryDay[] = [];
    for (let k = 0; k < dayList.length; k++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const day = dayList[Math.floor((seed / 4294967296) * dayList.length)];
      picked.push(...counted.filter((d) => d.day === day));
    }
    draws.push(shares(credit(picked, people)));
  }
  const topIndex = (s: number[]) => s.indexOf(Math.max(...s));
  const pointTop = topIndex(point);

  const allViews = people.map((p) => [...p.views.values()].reduce((s, m) => s + [...m.values()].reduce((a, b) => a + b, 0), 0));
  const campaignViews = allViews.reduce((a, b) => a + b, 0);
  const countryViews = new Map<string, number>();
  for (const p of people) for (const [cc, m] of p.views) countryViews.set(cc, (countryViews.get(cc) ?? 0) + [...m.values()].reduce((a, b) => a + b, 0));

  const influencers: InfluencerAttribution[] = people.map((p, i) => {
    const sorted = draws.map((d) => d[i]).sort((a, b) => a - b);
    const role = roleOf(point[i], i === pointTop);
    const sameRole = draws.filter((d) => roleOf(d[i], topIndex(d) === i) === role).length / RESAMPLES;
    const byCountry = [...p.views].map(([cc, m]) => [cc, [...m.values()].reduce((a, b) => a + b, 0)] as const)
      .sort((a, b) => b[1] - a[1]);
    const total = allViews[i];
    const viewsShare = campaignViews > 0 ? total / campaignViews : 0;
    const topCities: InfluencerCityReach[] = byCountry.slice(0, TOP_COUNTRIES).map(([cc, views]) => ({
      city: countryNames[cc] ?? cc, country: cc,
      viewsShare: total > 0 ? views / total : 0,
      shareOfCity: (countryViews.get(cc) ?? 0) > 0 ? views / countryViews.get(cc)! : 0,
      isConverting: converting.has(cc),
      isMeasured: measured.has(cc),
    }));
    const telling = byCountry.filter(([cc, views]) => {
      const ofCountry = (countryViews.get(cc) ?? 0) > 0 ? views / countryViews.get(cc)! : 0;
      return ofCountry >= MOSTLY_THEIRS && ofCountry - viewsShare >= ABOVE_USUAL_SHARE;
    }).map(([cc]) => cc);
    return {
      influencerId: p.influencerId, name: p.name, source,
      roseWhereMostlyThem: telling.filter((cc) => converting.has(cc)).map((cc) => countryNames[cc] ?? cc),
      flatWhereMostlyThem: telling.filter((cc) => measured.has(cc) && !converting.has(cc)).map((cc) => countryNames[cc] ?? cc),
      liftShare: point[i],
      low: sorted[Math.floor(RESAMPLES * 0.025)], high: sorted[Math.floor(RESAMPLES * 0.975) - 1],
      leadProbability: draws.filter((d) => topIndex(d) === i).length / RESAMPLES,
      role, confidence: sameRole, confidenceLevel: confidenceLevel(sameRole),
      conversion: basis === "converting" ? conversionOf(point[i], viewsShare) : capAtLow(conversionOf(point[i], viewsShare)),
      viewsShareOfCampaign: viewsShare,
      convertingViewsShare: total > 0 ? byCountry.filter(([cc]) => converting.has(cc)).reduce((s, [, v]) => s + v, 0) / total : 0,
      totalViews: total,
      topCities,
    };
  }).sort((a, b) => b.liftShare - a.liftShare);

  const leader = basis === "converting" ? influencers.find((x) => x.leadProbability >= ATTRIBUTION_LEAD_THRESHOLD) : undefined;
  return {
    method: ATTRIBUTION_METHOD,
    cityLiftExplained: liftExplained(counted, people),
    leaderId: leader?.influencerId ?? null,
    leadThreshold: ATTRIBUTION_LEAD_THRESHOLD,
    basis,
    influencers,
  };
}
