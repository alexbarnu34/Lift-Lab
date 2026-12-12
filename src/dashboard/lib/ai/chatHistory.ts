import type { ChatTurn } from "@/lib/ai/campaignExplainer";
import { db } from "@/lib/db";

/** Owner: Job 4. Saves the chatbot conversations (ChatThread + ChatMessage) so the sidebar can list them (1.13). */

export class ChatThreadNotFoundError extends Error {
  constructor(threadId: string) {
    super(`Chat thread not found for this campaign: ${threadId}`);
    this.name = "ChatThreadNotFoundError";
  }
}

export interface ChatExchange {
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
        (await tx.chatThread.create({ data: { campaignId, title: toThreadTitle(exchange.question) } })).id;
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

/** Offline history for working without a database: nothing is kept between requests. */
export class MockChatHistory implements ChatHistory {
  async readTurns(): Promise<ChatTurn[]> {
    return [];
  }

  async saveExchange(_campaignId: string, threadId: string | undefined): Promise<string> {
    return threadId ?? "mock-thread";
  }
}

export function createChatHistory(): ChatHistory {
  return process.env.DATABASE_URL ? new DatabaseChatHistory() : new MockChatHistory();
}
