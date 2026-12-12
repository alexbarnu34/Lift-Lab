import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildClaudeRequest,
  EXPLAINER_SYSTEM_PROMPT,
  FakeCampaignExplainer,
  type ExplanationRequest,
} from "../lib/ai/campaignExplainer";
import { buildCampaignSummary, type SummaryRows } from "../lib/ai/campaignSummary";
import { simulated_summary } from "../lib/mock/fixtures";

function seededRows(overrides: Partial<SummaryRows> = {}): SummaryRows {
  return {
    campaign: { title: "Demo A", start: new Date("2026-10-21T00:00:00Z"), durationDays: 21, isSeeded: true },
    song: { title: "Song A", artist: "Artist A" },
    targets: [
      { metric: "extra_streams", goal: 50000 },
      { metric: "influencers_joined", goal: 3 },
      { metric: "sound_creates", goal: 2000 },
      { metric: "campaign_views", goal: 500000 },
    ],
    inviteStatuses: ["joined", "joined", "invited"],
    latestSnapshots: [{ views: 1000, source: "simulated" }, { views: 500, source: "simulated" }, null],
    soundCreates: [{ creates: 10, source: "simulated" }, { creates: 5, source: "simulated" }],
    streamSources: ["simulated"],
    waves: [{ date: new Date("2026-10-27T00:00:00Z"), size: 3, timing: "followed" }],
    latestLift: { extraStreamsPerDay: 2110.4, low: 1831.5, high: 2404.8 },
    verdict: null,
    asOf: new Date("2026-11-19T00:00:00Z"),
    ...overrides,
  };
}

test("summary: target values come from stored rows, in the fixed metric order", () => {
  const summary = buildCampaignSummary(seededRows());
  assert.deepEqual(
    summary.targets.map((t) => [t.metric, t.current.value, t.status]),
    [
      ["influencers_joined", 2, "in_progress"],
      ["campaign_views", 1500, "in_progress"],
      ["sound_creates", 15, "in_progress"],
      ["extra_streams", Math.round(2110.4 * 21), "in_progress"],
    ],
  );
  assert.deepEqual(summary.influencers, { joined: 2, invited: 1, videos: 3 });
  assert.equal(summary.campaign.timeElapsedRatio, 1);
  assert.deepEqual(summary.waves, [{ date: "2026-10-27", size: 3, timing: "followed" }]);
});

test("summary: seeded data is labelled simulated everywhere", () => {
  const summary = buildCampaignSummary(seededRows());
  assert.deepEqual(summary.sources, ["simulated"]);
  assert.ok(summary.targets.every((t) => t.current.source === "simulated"));
  assert.equal(summary.lift?.source, "simulated");
});

test("summary: missing data stays null (never a guessed zero)", () => {
  const summary = buildCampaignSummary(seededRows({ latestSnapshots: [null], soundCreates: [], latestLift: null }));
  const byMetric = Object.fromEntries(summary.targets.map((t) => [t.metric, t]));
  assert.equal(byMetric.campaign_views.current.value, null);
  assert.equal(byMetric.campaign_views.status, "not_started");
  assert.equal(byMetric.sound_creates.current.value, null);
  assert.equal(byMetric.extra_streams.current.value, null);
  assert.equal(summary.lift, null);
});

test("summary: a range that includes 0 is 'no clear effect'", () => {
  const summary = buildCampaignSummary(seededRows({ latestLift: { extraStreamsPerDay: 40, low: -100, high: 180 } }));
  assert.equal(summary.lift?.noClearEffect, true);
});

test("summary: the verdict boxes carry their own lift", () => {
  const summary = buildCampaignSummary(
    seededRows({
      verdict: {
        kind: "final",
        computedAt: new Date("2026-11-19T00:00:00Z"),
        socialSize: "Big reach.",
        situation: "scale",
        reason: "Repeat it bigger.",
        lift: { extraStreamsPerDay: 2000, low: 1800, high: 2400 },
      },
    }),
  );
  assert.equal(summary.verdict?.situation, "scale");
  assert.equal(summary.verdict?.recommendation, "Repeat it bigger.");
  assert.deepEqual(summary.verdict?.conversion, {
    extraStreamsPerDay: 2000, low: 1800, high: 2400, noClearEffect: false, source: "simulated",
  });
});

const request: ExplanationRequest = {
  summary: simulated_summary,
  question: "Should we spend more?",
  quotedVerdictBox: "Repeat the campaign at a larger size.",
  history: [
    { role: "user", content: "How is it going?" },
    { role: "assistant", content: "Well (simulated)." },
  ],
};

test("claude request: rules and the stored summary go in the system prompt", () => {
  const built = buildClaudeRequest(request, "claude-opus-5-5");
  assert.equal(built.model, "claude-opus-5-5");
  assert.equal(built.system[0].text, EXPLAINER_SYSTEM_PROMPT);
  assert.ok(built.system[1].text.includes(JSON.stringify(simulated_summary, null, 2)));
});

test("claude request: history comes first, then the question with the quoted box", () => {
  const built = buildClaudeRequest(request, "claude-opus-5-5");
  assert.deepEqual(built.messages.map((m) => m.role), ["user", "assistant", "user"]);
  const last = built.messages[2].content;
  assert.ok(last.startsWith('Quoted verdict box: "Repeat the campaign at a larger size."'));
  assert.ok(last.endsWith("Should we spend more?"));
});

test("system prompt keeps the measurement rules", () => {
  assert.match(EXPLAINER_SYSTEM_PROMPT, /Never calculate/);
  assert.match(EXPLAINER_SYSTEM_PROMPT, /no clear effect/);
  assert.match(EXPLAINER_SYSTEM_PROMPT, /simulated demo data/);
  assert.match(EXPLAINER_SYSTEM_PROMPT, /this video made X streams/);
});

test("fake explainer labels itself and simulated data", async () => {
  const answer = await new FakeCampaignExplainer().explain({ ...request, quotedVerdictBox: undefined, history: [] });
  assert.ok(answer.startsWith("[offline answer, no AI]"));
  assert.ok(answer.includes("This data is simulated."));
});
