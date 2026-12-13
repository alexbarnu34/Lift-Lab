import type { VerdictAssessment, VerdictKind, VerdictView } from "@/lib/contracts";
import { db } from "@/lib/db";
import { SITUATION_TEXT } from "@/lib/domain/situation";
import { getLatestVerdict } from "@/lib/verdicts";
import { askAnalyst } from "./analyst";
import { createCampaignExplainer, FakeCampaignExplainer } from "./campaignExplainer";
import { loadCampaignSummary } from "./campaignSummary";
import { DatabaseChatHistory } from "./chatHistory";

/**
 * Owner: Job 4. Box 3's text written by the analyst after it reads the evidence. The situation itself stays the
 * fixed rule's (repeatable, tested by Job 2); the analyst explains it and says when the evidence argues against it.
 * Stored as a chat thread, one per verdict, so it is written once and the label can continue the conversation.
 */

export function assessmentThreadTitle(verdict: Pick<VerdictView, "kind" | "computedAt">): string {
  return `Analyst's read of the ${verdict.kind} verdict (${verdict.computedAt.slice(0, 16).replace("T", " ")} UTC)`;
}

export function buildAssessmentQuestion(verdict: Pick<VerdictView, "kind" | "situation" | "recommendation">): string {
  const situation = SITUATION_TEXT[verdict.situation];
  return (
    `Write the recommendation text for box 3 of the ${verdict.kind} verdict. ` +
    `Lift Lab's fixed rule chose "${situation.label}" (${situation.description}) with the sentence: "${verdict.recommendation}". ` +
    "First check the evidence with your tools: daily streams before and during the campaign against the expected line, " +
    "how the control songs moved, and the posting days and their timing. Then write 2 to 4 sentences for the marketer: " +
    "what to do with the next euro and why, based on what you saw. Say plainly if the evidence is weaker than the rule suggests " +
    "or argues against it. Don't start with the situation label; it is already shown above your text."
  );
}

export async function assessVerdict(ownerId: string, campaignId: string, kind: VerdictKind, now: Date): Promise<VerdictAssessment> {
  const verdict = await getLatestVerdict(ownerId, campaignId, kind);
  const title = assessmentThreadTitle(verdict);
  const answered = { kind: verdict.kind, verdictComputedAt: verdict.computedAt };

  const stored = await db.chatThread.findFirst({
    where: { campaignId, title },
    orderBy: { createdAt: "desc" },
    include: { messages: { where: { role: "assistant" }, orderBy: { createdAt: "asc" }, take: 1 } },
  });
  if (stored?.messages[0]) return { ...answered, text: stored.messages[0].content, threadId: stored.id };

  const explainer = createCampaignExplainer();
  // No LLM configured: box 3 keeps the rule's sentence instead of an "[offline answer]" placeholder.
  if (explainer instanceof FakeCampaignExplainer) return { ...answered, text: null, threadId: null };

  const question = buildAssessmentQuestion(verdict);
  const summary = await loadCampaignSummary(ownerId, campaignId, now);
  const text = await askAnalyst(explainer, { ownerId, campaignId, now }, { summary, question, history: [] });
  const threadId = await new DatabaseChatHistory().saveExchange(campaignId, undefined, { title, question, answer: text });
  return { ...answered, text, threadId };
}
