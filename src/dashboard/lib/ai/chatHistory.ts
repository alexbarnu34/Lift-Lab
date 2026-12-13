import type { ChatTurn } from "@/lib/ai/campaignExplainer";
import { getCampaign } from "@/lib/campaigns";
import type { ChatThreadSummary, ChatThreadView } from "@/lib/contracts";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";

/** Owner: Job 4. Saves the chatbot conversations (ChatThread + ChatMessage) so the sidebar can list them (1.13). */

/** A NotFoundError, so Job 2's toErrorResponse answers 404. */
export class ChatThreadNotFoundError extends NotFoundError {
  constructor(threadId: string) {
    super(`Chat thread not found: ${threadId}`);
    this.name = "ChatThreadNotFoundError";
  }
}

export interface ChatExchange {
  /** Title for a new thread; defaults to the question. */
  title?: string;
  question: string;
  quotedVerdictBox?: string;
  answer: string;
}

export interface ChatHistory {
  /** Earlier turns of the thread, oldest first. Throws ChatThreadNotFoundError if the thread is not this campaign's. */
  readTurns(campaignId: string, threadId: string): Promise<ChatTurn[]>;
  /** Stores one question + answer; starts a new thread when threadId is undefined. Returns the thread id. */
  saveExchange(campaignId: string, threadId: string | undefined, exchange: ChatExchange): Promise<string>;
}

const THREAD_TITLE_LENGTH = 60;

export class DatabaseChatHistory implements ChatHistory {
  async readTurns(campaignId: string, threadId: string): Promise<ChatTurn[]> {
    const thread = await db.chatThread.findFirst({
      where: { id: threadId, campaignId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!thread) throw new ChatThreadNotFoundError(threadId);
    return thread.messages.map((message) => ({ role: message.role, content: message.content }));
  }

  async saveExchange(campaignId: string, threadId: string | undefined, exchange: ChatExchange): Promise<string> {
    return db.$transaction(async (tx) => {
      const id =
        threadId ??
        (await tx.chatThread.create({ data: { campaignId, title: exchange.title ?? toThreadTitle(exchange.question) } })).id;
      // Two inserts so createdAt orders the question before the answer.
      await tx.chatMessage.create({
        data: { threadId: id, role: "user", content: exchange.question, quotedVerdictBox: exchange.quotedVerdictBox },
      });
      await tx.chatMessage.create({ data: { threadId: id, role: "assistant", content: exchange.answer } });
      return id;
    });
  }
}

function toThreadTitle(question: string): string {
  const oneLine = question.replace(/\s+/g, " ").trim();
  return oneLine.length <= THREAD_TITLE_LENGTH ? oneLine : `${oneLine.slice(0, THREAD_TITLE_LENGTH - 1)}…`;
}

// ---------- reading the history back for the label (sidebar list + reopening a chat) ----------

/** The campaign's chats, newest first. Only the owner's campaigns: another label's id answers "not found". */
export async function listChatThreads(ownerId: string, campaignId: string): Promise<ChatThreadSummary[]> {
  await getCampaign(ownerId, campaignId);
  const threads = await db.chatThread.findMany({
    where: { campaignId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { messages: true } } },
  });
  return threads.map((thread) => ({
    id: thread.id,
    title: thread.title,
    createdAt: thread.createdAt.toISOString(),
    messageCount: thread._count.messages,
  }));
}

export async function getChatThread(ownerId: string, threadId: string): Promise<ChatThreadView> {
  const thread = await db.chatThread.findFirst({
    where: { id: threadId, campaign: { ownerId } },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!thread) throw new ChatThreadNotFoundError(threadId);
  return {
    id: thread.id,
    campaignId: thread.campaignId,
    title: thread.title,
    createdAt: thread.createdAt.toISOString(),
    messages: thread.messages.map((message) => ({
      role: message.role,
      content: message.content,
      quotedVerdictBox: message.quotedVerdictBox,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}
