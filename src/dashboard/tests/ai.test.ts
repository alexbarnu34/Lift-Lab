import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildClaudeRequest,
  EXPLAINER_SYSTEM_PROMPT,
  FakeCampaignExplainer,
  type ExplanationRequest,
} from "../lib/ai/campaignExplainer";
import { toCampaignSummary } from "../lib/ai/campaignSummary";
import { simulated_dashboard, simulated_summary, simulated_verdict } from "../lib/mock/fixtures";

test("summary repeats the dashboard's targets and waves unchanged", () => {
  const summary = toCampaignSummary(simulated_dashboard, simulated_verdict);
  assert.deepEqual(summary.targets, simulated_dashboard.targets);
  assert.deepEqual(summary.waves, simulated_dashboard.waves);
  assert.equal(summary.campaign.title, simulated_dashboard.campaign.title);
  assert.equal(summary.campaign.start, simulated_dashboard.campaign.start.slice(0, 10));
});

test("summary counts influencers and their videos from the dashboard rows", () => {
  const summary = toCampaignSummary(simulated_dashboard, simulated_verdict);
  const joined = simulated_dashboard.influencers.filter((row) => row.status === "joined").length;
  const videos = simulated_dashboard.influencers.reduce((total, row) => total + row.videos.length, 0);
  assert.deepEqual(summary.influencers, { joined, invited: simulated_dashboard.influencers.length - joined, videos });
});

test("summary lift comes from the verdict, in whole streams, and keeps its source", () => {
  const verdict = { ...simulated_verdict, conversion: { ...simulated_verdict.conversion, extraStreamsPerDay: 2110.29, low: 1831.5, high: 2404.8 } };
  const summary = toCampaignSummary(simulated_dashboard, verdict);
  assert.deepEqual(summary.lift, { extraStreamsPerDay: 2110, low: 1832, high: 2405, noClearEffect: false, source: "simulated" });
  assert.deepEqual(summary.verdict?.conversion, summary.lift);
  assert.equal(summary.verdict?.recommendation, simulated_verdict.recommendation);
});

test("no stored verdict means no lift (never a guessed number)", () => {
  const summary = toCampaignSummary(simulated_dashboard, null);
  assert.equal(summary.lift, null);
  assert.equal(summary.verdict, null);
});

test("simulated sources are listed so the chatbot says the data is simulated", () => {
  assert.deepEqual(toCampaignSummary(simulated_dashboard, simulated_verdict).sources, ["simulated"]);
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
