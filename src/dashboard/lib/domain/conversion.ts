import type { InfluencerConversion } from "@/lib/contracts";

// Decision rule: an influencer's conversion level from their share of the city lift (MVP-17).

const CONVERSION_LEVELS: InfluencerConversion[] = ["very_low", "low", "medium", "high", "very_high"];
/** Lower bounds of the share of the city lift for low, medium, high and very high. */
const CONVERSION_CUTS = [0.03, 0.1, 0.2, 0.4];
/** Lift share under 70% of views share: most of their views landed where streams did not rise. */
const WASTED_VIEWS_RATIO = 0.7;

export function conversionOf(liftShare: number, viewsShare: number): InfluencerConversion {
  let level = CONVERSION_CUTS.filter((cut) => liftShare >= cut).length;
  const efficiency = viewsShare > 0 ? liftShare / viewsShare : 0;
  if (efficiency < WASTED_VIEWS_RATIO) level = Math.max(0, level - 1);
  return CONVERSION_LEVELS[level];
}
