import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateExtraStreamsSoFar, countElapsedDays, isNoClearEffect } from "../lib/domain/lift";

test("no clear effect when the range includes 0", () => {
  assert.equal(isNoClearEffect(-100, 300), true);
  assert.equal(isNoClearEffect(0, 300), true);
  assert.equal(isNoClearEffect(589, 2134), false);
  assert.equal(isNoClearEffect(-300, -10), false);
});

test("elapsed days are clamped to 0..duration", () => {
  const start = new Date("2026-11-28T00:00:00Z");
  assert.equal(countElapsedDays(start, 28, new Date("2026-11-20T00:00:00Z")), 0);
  assert.equal(countElapsedDays(start, 28, new Date("2026-12-12T09:00:00Z")), 14);
  assert.equal(countElapsedDays(start, 28, new Date("2027-02-01T00:00:00Z")), 28);
});

test("extra streams so far = lift per day x elapsed days, rounded", () => {
  assert.equal(calculateExtraStreamsSoFar(934.4, 14), 13082);
  assert.equal(calculateExtraStreamsSoFar(1890, 0), 0);
});
