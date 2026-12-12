import { NextResponse } from "next/server";
import type { ChatThreadSummary } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { InvalidRequestError, toErrorResponse } from "@/lib/errors";
import { listChatThreads } from "@/lib/ai/chatHistory";

/** GET /api/chat/threads?campaignId=… (Job 4): the campaign's past chats for the sidebar, newest first. */
export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const campaignId = new URL(request.url).searchParams.get("campaignId");
    if (!campaignId) throw new InvalidRequestError("campaignId is required");
    return NextResponse.json<ChatThreadSummary[]>(await listChatThreads(user.id, campaignId));
  } catch (error) {
    return toErrorResponse(error);
  }
}
