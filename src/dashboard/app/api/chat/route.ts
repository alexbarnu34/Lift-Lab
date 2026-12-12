import { NextResponse } from "next/server";
import type { ChatRequest, ChatResponse } from "@/lib/contracts";
import { getSessionUser } from "@/lib/auth";
import { createCampaignExplainer, ExplainerRefusedError } from "@/lib/ai/campaignExplainer";
import { CampaignNotFoundError, createCampaignSummarySource } from "@/lib/ai/campaignSummary";
import { ChatThreadNotFoundError, createChatHistory } from "@/lib/ai/chatHistory";

const MAX_MESSAGE_LENGTH = 2000;

/** POST /api/chat (Job 4): answers a question about one campaign from its stored results, and saves the exchange. */
export async function POST(request: Request) {
  // HACKATHON SHORTCUT: any logged-in label may ask about any campaign id. Proper fix: check campaign.ownerId
  // against the session user once Job 2's session reads the LabelUser from the database.
  if (!(await getSessionUser())) return errorResponse("Log in first", 401);

  const body = (await request.json()) as Partial<ChatRequest>;
  const message = body.message?.trim();
  if (!body.campaignId || !message) return errorResponse("campaignId and message are required", 400);
  if (message.length > MAX_MESSAGE_LENGTH) return errorResponse("Message is too long", 400);

  const history = createChatHistory();
  try {
    const summary = await createCampaignSummarySource().loadSummary(body.campaignId);
    const turns = body.threadId ? await history.readTurns(body.campaignId, body.threadId) : [];
    const answer = await createCampaignExplainer().explain({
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
    return NextResponse.json<ChatResponse>({
      threadId,
      answer,
      usedSimulatedData: summary.sources.includes("simulated"),
    });
  } catch (error) {
    if (error instanceof CampaignNotFoundError || error instanceof ChatThreadNotFoundError) {
      return errorResponse(error.message, 404);
    }
    if (error instanceof ExplainerRefusedError) return errorResponse(error.message, 422);
    console.error("POST /api/chat failed", error);
    return errorResponse("The assistant could not answer right now. Try again in a moment.", 502);
  }
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}
