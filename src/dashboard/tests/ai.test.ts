import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { ANALYST_TOOLS } from "../lib/ai/analystTools";
import { describeMovement, summarizePeriod, type StreamDay } from "../lib/ai/campaignEvidence";
import {
  buildClaudeRequest,
  ClaudeCampaignExplainer,
  EXPLAINER_SYSTEM_PROMPT,
  ExplainerRefusedError,
  FakeCampaignExplainer,
  MAX_TOOL_ROUNDS,
  type AnalystToolbox,
  type ExplanationRequest,
} from "../lib/ai/campaignExplainer";
import { buildAssessmentQuestion } from "../lib/ai/verdictAssessment";
import { InvalidRequestError } from "../lib/errors";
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
  const last = String(built.messages[2].content);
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

test("claude request: tools only when a toolbox is given, prompt and summary cached", () => {
  assert.equal("tools" in buildClaudeRequest(request, "claude-opus-5-5"), false);
  const toolbox: AnalystToolbox = { run: async () => ({}) };
  const built = buildClaudeRequest({ ...request, toolbox }, "claude-opus-5-5");
  assert.deepEqual(built.tools?.map((tool) => tool.name), ANALYST_TOOLS.map((tool) => tool.name));
  assert.deepEqual(built.cache_control, { type: "ephemeral" });
});

test("system prompt keeps the analyst within stored numbers and the rule's verdict", () => {
  assert.match(EXPLAINER_SYSTEM_PROMPT, /call compare_periods/);
  assert.match(EXPLAINER_SYSTEM_PROMPT, /never claim the stored situation is different/);
  assert.match(EXPLAINER_SYSTEM_PROMPT, /insufficient_history/);
});

type CreateParams = Parameters<Anthropic["beta"]["messages"]["create"]>[0];

/** A scripted Messages API: returns the given responses in order and records every request. */
function scriptedClient(responses: Partial<Anthropic.Beta.BetaMessage>[]) {
  const calls: CreateParams[] = [];
  const client = {
    beta: {
      messages: {
        create: async (params: CreateParams) => {
          calls.push(structuredClone(params));
          const next = responses.shift();
          if (!next) throw new Error("no scripted response left");
          return next as Anthropic.Beta.BetaMessage;
        },
      },
    },
  };
  return { client: client as unknown as ConstructorParameters<typeof ClaudeCampaignExplainer>[2], calls };
}

const toolUse = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input }) as Anthropic.Beta.BetaToolUseBlock;
const answer = (text: string) => ({ stop_reason: "end_turn" as const, content: [{ type: "text", text, citations: null }] as Anthropic.Beta.BetaContentBlock[] });

test("agent loop: runs the tools the model asks for and answers with what they returned", async () => {
  const asked: string[] = [];
  const toolbox: AnalystToolbox = {
    run: async (name) => {
      asked.push(name);
      if (name === "rerun_lift_without_control") throw new InvalidRequestError("Unknown song id x");
      return { averageStreams: 1200 };
    },
  };
  const { client, calls } = scriptedClient([
    { stop_reason: "tool_use", content: [toolUse("t1", "get_control_songs", {}), toolUse("t2", "rerun_lift_without_control", { songId: "x" })] },
    answer("Streams rose 1,200 a day (Spotify charts)."),
  ]);
  const text = await new ClaudeCampaignExplainer("key", "claude-opus-5-5", client).explain({ ...request, toolbox });
  assert.equal(text, "Streams rose 1,200 a day (Spotify charts).");
  assert.deepEqual(asked, ["get_control_songs", "rerun_lift_without_control"]);
  const second = calls[1].messages;
  assert.equal(second.at(-2)?.role, "assistant");
  const results = second.at(-1)?.content as Anthropic.Beta.BetaToolResultBlockParam[];
  assert.deepEqual(results.map((r) => [r.tool_use_id, r.is_error ?? false]), [["t1", false], ["t2", true]]);
  assert.equal(results[1].content, "Unknown song id x");
});

test("agent loop: after the last tool round the model must answer in words", async () => {
  const toolbox: AnalystToolbox = { run: async () => ({}) };
  const rounds = Array.from({ length: MAX_TOOL_ROUNDS }, (_, i) => ({
    stop_reason: "tool_use" as const, content: [toolUse(`t${i}`, "get_posting_days", {})],
  }));
  const { client, calls } = scriptedClient([...rounds, answer("Done.")]);
  assert.equal(await new ClaudeCampaignExplainer("key", "m", client).explain({ ...request, toolbox }), "Done.");
  assert.deepEqual(calls.map((c) => c.tool_choice?.type), [...rounds.map(() => "auto"), "none"]);
});

test("agent loop: a refusal is reported, never shown as an answer", async () => {
  const { client } = scriptedClient([{ stop_reason: "refusal", content: [] }]);
  await assert.rejects(new ClaudeCampaignExplainer("key", "m", client).explain(request), ExplainerRefusedError);
});

const day = (date: string, phase: StreamDay["phase"], streams: number | null, extra: number | null): StreamDay => ({
  date, phase, streams, expectedWithoutCampaign: streams === null || extra === null ? null : streams - extra,
  extraStreams: extra, chartRank: null, unusualJump: false, tiktokViews: null, source: "simulated",
});

test("period summary averages only days with data and never fills gaps", () => {
  const days = [day("2026-12-01", "before", 1000, null), day("2026-12-02", "before", null, null), day("2026-12-03", "during", 1500, 400)];
  const stats = summarizePeriod(days, { from: "2026-12-01", to: "2026-12-03" });
  assert.equal(stats.daysWithStreams, 2);
  assert.equal(stats.averageStreams, 1250);
  assert.equal(stats.averageExtraStreams, 400);
  assert.equal(stats.totalExtraStreams, 400);
  assert.throws(() => summarizePeriod(days, { from: "1 Dec", to: "2026-12-03" }), InvalidRequestError);
});

test("control movement compares the 14 days before with the campaign days", () => {
  const start = Date.parse("2026-12-10");
  const rows = [{ day: start - 86_400_000, streams: 1000 }, { day: start, streams: 1300 }, { day: start + 86_400_000, streams: 1100 }];
  assert.deepEqual(describeMovement(rows, { start, end: start + 7 * 86_400_000 }), {
    chartDaysBefore: 1, chartDaysDuring: 2, averageStreamsBefore: 1000, averageStreamsDuring: 1200, changePercent: 20,
  });
});

test("box 3 question names the rule's choice and asks the analyst to check the evidence first", () => {
  const question = buildAssessmentQuestion({ kind: "final", situation: "scale", recommendation: "Repeat it bigger." });
  assert.match(question, /"Scale"/);
  assert.match(question, /Repeat it bigger\./);
  assert.match(question, /check the evidence with your tools/);
});
