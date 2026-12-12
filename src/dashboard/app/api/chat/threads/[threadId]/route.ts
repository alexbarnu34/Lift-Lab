import { NextResponse } from "next/server";
import type { ChatThreadView } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { toErrorResponse } from "@/lib/errors";
import { getChatThread } from "@/lib/ai/chatHistory";

/** GET /api/chat/threads/[threadId] (Job 4): one past chat with all its messages, to reopen it in the chat panel. */
export async function GET(_request: Request, context: { params: Promise<{ threadId: string }> }) {
  try {
    const user = await requireSessionUser();
    const { threadId } = await context.params;
    return NextResponse.json<ChatThreadView>(await getChatThread(user.id, threadId));
  } catch (error) {
    return toErrorResponse(error);
  }
}
