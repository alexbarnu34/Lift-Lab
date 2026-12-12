import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY } from "../lib/ml/measurement";
import { measureSimulatedMarket, MIN_LIFT_PERCENT, type SimulatedPanelDay } from "../lib/ml/simulatedMarkets";

const start = Date.parse("2026-11-25");
const panel = (lift: number): SimulatedPanelDay[] => Array.from({ length: 21 }, (_, i) => {
  const t = start + (i - 14) * DAY;
  const wobble = 1 + 0.03 * Math.sin(i * 1.7);
  return { countryCode: "DE", date: new Date(t), streams: Math.round(1000 * wobble * (t >= start ? 1 + lift : 1)) };
});
const window = { start, until: start + 7 * DAY };

test("a simulated country that rose clearly converts, with a range above zero", () => {
  const r = measureSimulatedMarket(panel(0.25), "DE", window);
  assert.equal(r.status, "ready");
  assert.ok(r.summary!.low > 0 && r.summary!.isConverting);
  assert.ok(Math.abs(r.summary!.liftPercent - 25) < 4, String(r.summary!.liftPercent));
  assert.equal(r.summary!.source, "simulated");
});

test("a small rise inside the noise is not called converting", () => {
  const r = measureSimulatedMarket(panel(MIN_LIFT_PERCENT / 200), "DE", window);
  assert.equal(r.summary!.isConverting, false);
});

test("too few days before the campaign: no estimate", () => {
  const r = measureSimulatedMarket(panel(0.2).slice(8), "DE", window);
  assert.equal(r.status, "insufficient_history");
  assert.equal(r.summary, undefined);
});
