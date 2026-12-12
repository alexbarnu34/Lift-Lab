import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildChartFeatures,
  COUNTRY_CODES,
  isAnomalyLogJump,
  ML_METHOD,
  predictDailyLogDelta,
} from "../lib/ml/gbrEvaluator";

test("cloud GBR artifact loads trained trees for all 11 target countries", () => {
  assert.equal(ML_METHOD, "gbr_1y_multicountry_cloud");
  assert.ok(COUNTRY_CODES.includes("RO"));
  assert.ok(COUNTRY_CODES.includes("IT"));
  assert.ok(COUNTRY_CODES.includes("DE"));
  assert.ok(COUNTRY_CODES.includes("US"));
  assert.equal(COUNTRY_CODES.length, 11);
});

test("cloud GBR predicts finite daily log deltas and flags genuine breakout spikes", () => {
  const feats = buildChartFeatures(Math.log(25_000), 0.08, 0.15, 12, new Date("2026-12-05T00:00:00Z"), "RO");
  assert.equal(feats.length, 7);
  const predicted = predictDailyLogDelta(feats);
  assert.ok(Number.isFinite(predicted));
  assert.ok(Math.abs(predicted) < 1.0);

  assert.equal(isAnomalyLogJump(predicted + 0.02, predicted), false);
  assert.equal(isAnomalyLogJump(predicted + 0.65, predicted), true);
});
