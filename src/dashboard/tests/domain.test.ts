import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateTargetStatus } from "../lib/domain/targetStatus";
import { calculateTimeElapsedRatio } from "../lib/domain/timeElapsed";

test("target status: null is not started", () => {
  assert.equal(calculateTargetStatus(10, null), "not_started");
});
test("target status: below goal is in progress, at goal is completed", () => {
  assert.equal(calculateTargetStatus(10, 0), "in_progress");
  assert.equal(calculateTargetStatus(10, 9), "in_progress");
  assert.equal(calculateTargetStatus(10, 10), "completed");
});
test("time elapsed ratio is clamped to 0..1", () => {
  const start = new Date("2026-12-01T00:00:00Z");
  assert.equal(calculateTimeElapsedRatio(start, 10, new Date("2026-11-20T00:00:00Z")), 0);
  assert.equal(calculateTimeElapsedRatio(start, 10, new Date("2026-12-06T00:00:00Z")), 0.5);
  assert.equal(calculateTimeElapsedRatio(start, 10, new Date("2027-01-01T00:00:00Z")), 1);
});

import { buildNextEuroActions } from "../lib/domain/nextEuro";
import type { CampaignAttributionView, CountryLiftSummary, InfluencerAttribution } from "../lib/contracts";

function country(name: string, liftPercent: number, isConverting: boolean, share: number): CountryLiftSummary {
  return {
    country: name, countryCode: name.slice(0, 2).toUpperCase(), tiktokViewsShare: share, totalTiktokViews: 0,
    totalKeywordSearches: 0, topKeywords: [], spotifyExtraPerDay: 0, youtubeExtraPerDay: 0, extraStreamsPerDay: 0,
    low: 0, high: 0, liftPercent, isConverting, anomalyDays: 0, method: "test", source: "simulated",
  };
}

function person(name: string, conversion: InfluencerAttribution["conversion"], leadProbability = 0): InfluencerAttribution {
  return {
    influencerId: name, name, liftShare: 0, low: 0, high: 0, leadProbability, role: "helped", confidence: 0,
    confidenceLevel: "low", conversion, viewsShareOfCampaign: 0, convertingViewsShare: 0, totalViews: 0,
    topCities: [], roseWhereMostlyThem: [], flatWhereMostlyThem: [], source: "simulated",
  };
}

const cities = [country("Romania", 37.6, true, 0.18), country("Germany", 25, true, 0.08), country("Italy", 19, true, 0.06), country("Austria", 0.6, false, 0.1), country("Spain", -1, false, 0.04)];
const attribution: CampaignAttributionView = {
  method: "test", cityLiftExplained: 0.8, leaderId: "Ana", leadThreshold: 0.8, basis: "converting",
  influencers: [person("Ana", "very_high", 0.86), person("Daria", "high"), person("Emil", "low"), person("Florin", "very_low")],
};

test("next euro: a converting campaign invests in converters, targets the best countries, cuts empty reach", () => {
  const actions = buildNextEuroActions("scale", cities, attribution);
  assert.deepEqual(actions.map((a) => a.kind), ["invest", "target", "cut"]);
  assert.match(actions[0].text, /Ana and Daria: Ana led the lift \(86% confidence\)/);
  assert.match(actions[1].text, /Romania \(\+37\.6%\) and Germany \(\+25\.0%\)/);
  assert.match(actions[2].text, /Austria and Spain: 14% of the views, no extra streams, and of Florin/);
});

test("next euro: a campaign without a clear rise holds the budget and invests in nobody", () => {
  const actions = buildNextEuroActions("stop_change", cities, attribution);
  assert.equal(actions[0].kind, "hold");
  assert.ok(!actions.some((a) => a.kind === "invest"));
});

import { conversionOf } from "../lib/domain/conversion";

test("conversion: five levels from the share of the city lift", () => {
  assert.equal(conversionOf(0.55, 0.5), "very_high");
  assert.equal(conversionOf(0.24, 0.26), "high");
  assert.equal(conversionOf(0.12, 0.1), "medium");
  assert.equal(conversionOf(0.03, 0.03), "low");
  assert.equal(conversionOf(0.02, 0.02), "very_low");
});
test("conversion: one level lower when most views landed where streams did not rise", () => {
  assert.equal(conversionOf(0.048, 0.08), "very_low"); // low by share, but views mostly wasted
  assert.equal(conversionOf(0.25, 0.4), "medium");
});
