import { NextResponse } from "next/server";
import type { ChatRequest, ChatResponse } from "@/lib/contracts";
import { createCampaignExplainer } from "@/lib/ai/campaignExplainer";
import { simulated_summary } from "@/lib/mock/fixtures";

export async function POST(request: Request) {
  const body = (await request.json()) as ChatRequest;
  // TODO(Job4): build the summary from stored results in the db and store the thread and messages.
  const answer = await createCampaignExplainer().explain(simulated_summary, body.message, body.quotedVerdictBox);
  const response: ChatResponse = {
    threadId: body.threadId ?? "demo-thread",
    answer,
    usedSimulatedData: simulated_summary.sources.includes("simulated"),
  };
  return NextResponse.json(response);
}
