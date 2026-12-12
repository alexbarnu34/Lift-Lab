import assert from "node:assert/strict";
import { test } from "node:test";
import { attributeCountryLift, type CountryDay, type InfluencerViews } from "../lib/ml/attribution";
import { DAY } from "../lib/ml/measurement";

const start = Date.parse("2026-12-01");
const day = (n: number) => start + n * DAY;
const names = { RO: "Romania", IT: "Italy" };

function person(id: string, perDay: Record<string, number>): InfluencerViews {
  const views = new Map<string, Map<number, number>>();
  for (const [cc, v] of Object.entries(perDay)) views.set(cc, new Map(Array.from({ length: 10 }, (_, i) => [day(i - 2), v])));
  return { influencerId: id, name: id, views };
}
const lift = (cc: string, extra: number): CountryDay[] => Array.from({ length: 7 }, (_, i) => ({ countryCode: cc, day: day(i), extra }));

test("credits a converting country's lift to whoever reached it, and nobody for a flat one", () => {
  const ana = person("ana", { RO: 900, IT: 10 });
  const bogdan = person("bogdan", { RO: 100, IT: 990 });
  const result = attributeCountryLift([...lift("RO", 1000), ...lift("IT", 0)], new Set(["RO"]), new Set(["RO", "IT"]), names, [ana, bogdan], "simulated");
  assert.ok(result);
  const [first, second] = result.influencers;
  assert.equal(first.influencerId, "ana");
  assert.ok(Math.abs(first.liftShare - 0.9) < 1e-9);
  assert.ok(Math.abs(first.liftShare + second.liftShare - 1) < 1e-9);
  assert.equal(result.leaderId, "ana");
  assert.deepEqual(second.flatWhereMostlyThem, ["Italy"]); // Italy was mostly Bogdan's and did not rise
  assert.ok(first.convertingViewsShare > second.convertingViewsShare);
});

test("only falling days: nothing to split", () => {
  const result = attributeCountryLift(lift("RO", -50), new Set(), new Set(["RO"]), names, [person("ana", { RO: 100 })], "simulated");
  assert.equal(result, null);
});

test("no clear rise anywhere: the small daily gains are split, with no leader and no high conversion", () => {
  const ana = person("ana", { RO: 900 });
  const bogdan = person("bogdan", { RO: 100 });
  const result = attributeCountryLift(lift("RO", 80), new Set(), new Set(["RO"]), names, [ana, bogdan], "simulated");
  assert.ok(result);
  assert.equal(result.basis, "small_gains");
  assert.equal(result.leaderId, null);
  assert.equal(result.influencers[0].influencerId, "ana");
  assert.ok(result.influencers.every((i) => i.conversion === "low" || i.conversion === "very_low"));
});
