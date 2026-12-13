import { NextResponse } from "next/server";
import type { ChatRequest, ChatResponse } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { toErrorResponse } from "@/lib/errors";
import { createCampaignExplainer, ExplainerRefusedError } from "@/lib/ai/campaignExplainer";
import { loadCampaignSummary } from "@/lib/ai/campaignSummary";
import { DatabaseChatHistory } from "@/lib/ai/chatHistory";
import { askAnalyst } from "@/lib/ai/analyst";

const MAX_MESSAGE_LENGTH = 2000;

// Tool rounds (evidence reads + model calls) need more than the default function time on Vercel.
export const maxDuration = 90;

/** POST /api/chat (Job 4): the analyst answers a question about one of the label's campaigns from its evidence. */
export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = (await request.json()) as Partial<ChatRequest>;
    const message = body.message?.trim();
    if (!body.campaignId || !message) return errorResponse("campaignId and message are required", 400);
    if (message.length > MAX_MESSAGE_LENGTH) return errorResponse("Message is too long", 400);

    // Ownership is checked here: the summary only loads campaigns of the logged-in label.
    const now = new Date();
    const summary = await loadCampaignSummary(user.id, body.campaignId, now);
    const history = new DatabaseChatHistory();
    const turns = body.threadId ? await history.readTurns(body.campaignId, body.threadId) : [];
    const answer = await askAnalyst(createCampaignExplainer(), { ownerId: user.id, campaignId: body.campaignId, now }, {
      summary,
      question: message,
      quotedVerdictBox: body.quotedVerdictBox,
      history: turns,
    });
    const threadId = await history.saveExchange(body.campaignId, body.threadId, {
      question: message,
      quotedVerdictBox: body.quotedVerdictBox,
      answer,
    });
    return NextResponse.json<ChatResponse>({ threadId, answer, usedSimulatedData: summary.sources.includes("simulated") });
  } catch (error) {
    if (error instanceof ExplainerRefusedError) return errorResponse(error.message, 422);
    try {
      return toErrorResponse(error); // not logged in, campaign or chat thread not found
    } catch {
      console.error("POST /api/chat failed", error);
      return errorResponse("The assistant could not answer right now. Try again in a moment.", 502);
    }
  }
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}
