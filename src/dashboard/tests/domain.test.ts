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
