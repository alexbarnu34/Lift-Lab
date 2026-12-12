import type { CampaignAttributionView, CountryLiftSummary, InfluencerConversion, Situation } from "@/lib/contracts";

// Decision rules: "where to put the next euro" from what the analysis stored. No new numbers are
// computed here beyond sums and picks of stored ones, so every action can name its source.

export type NextEuroKind = "hold" | "invest" | "target" | "cut";

export interface NextEuroAction {
  kind: NextEuroKind;
  text: string;
}

const NOT_CONVERTING: ReadonlySet<Situation> = new Set<Situation>(["stop_change", "cut"]);
const STRONG: ReadonlySet<InfluencerConversion> = new Set<InfluencerConversion>(["very_high", "high"]);
const TOP_TARGET_COUNTRIES = 2;

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const asPercent = (share: number) => `${Math.round(share * 100)}%`;
const signedPercent = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;

export function buildNextEuroActions(
  situation: Situation,
  countries: CountryLiftSummary[],
  attribution: CampaignAttributionView | null,
): NextEuroAction[] {
  const actions: NextEuroAction[] = [];

  if (NOT_CONVERTING.has(situation)) {
    actions.push({ kind: "hold", text: "Don't add budget yet: streams did not clearly rise across Romania." });
  }

  const converters = (attribution?.influencers ?? []).filter((i) => STRONG.has(i.conversion));
  if (converters.length > 0 && !NOT_CONVERTING.has(situation)) {
    const leader = attribution?.influencers.find((i) => i.influencerId === attribution.leaderId);
    const why = leader
      ? `${leader.name} led the lift (${leader.leadProbability >= 0.995 ? ">99%" : asPercent(leader.leadProbability)} confidence)`
      : "their views turned into the most lift";
    actions.push({ kind: "invest", text: `Give the next budget to ${listNames(converters.map((i) => i.name))}: ${why}.` });
  }

  const bestCountries = countries
    .filter((c) => c.isConverting)
    .sort((a, b) => b.liftPercent - a.liftPercent)
    .slice(0, TOP_TARGET_COUNTRIES);
  if (bestCountries.length > 0) {
    const named = bestCountries.map((c) => `${c.country} (${signedPercent(c.liftPercent)})`);
    actions.push({ kind: "target", text: `Aim the next videos at ${listNames(named)}: the highest lift per stream.` });
  }

  const emptyCountries = countries.filter((c) => !c.isConverting);
  if (emptyCountries.length > 0) {
    const share = emptyCountries.reduce((sum, c) => sum + (c.tiktokViewsShare ?? 0), 0);
    const emptyCreators = (attribution?.influencers ?? []).filter((i) => i.conversion === "very_low").map((i) => i.name);
    const who = emptyCreators.length > 0 ? `, and of ${listNames(emptyCreators)}, whose views landed mostly there` : "";
    actions.push({
      kind: "cut",
      text: `Stop paying for reach in ${listNames(emptyCountries.map((c) => c.country))}: ${asPercent(share)} of the views, no extra streams${who}.`,
    });
  }

  return actions;
}
