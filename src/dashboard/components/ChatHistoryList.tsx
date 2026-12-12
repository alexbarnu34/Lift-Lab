"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ChatThreadSummary } from "@/lib/contracts";
import { getChatThreads } from "@/lib/api";
import { onChatsChanged } from "./campaignEvents";
import { formatShortDate } from "./format";

const SHOWN_AT_FIRST = 4;

/** Chat history under the open campaign (MVP-13): each saved chat reopens in the chat panel. */
export function ChatHistoryList({ campaignId }: { campaignId: string }) {
  const openThread = useSearchParams().get("chat");
  const [threads, setThreads] = useState<ChatThreadSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(() => {
    getChatThreads(campaignId)
      .then((list) => { setThreads(list); setFailed(false); })
      .catch(() => setFailed(true));
  }, [campaignId]);

  useEffect(() => {
    load();
    return onChatsChanged(load);
  }, [load]);

  const href = (threadId: string) => `/campaigns/${campaignId}?chat=${threadId}`;
  const shown = threads && !showAll ? threads.slice(0, SHOWN_AT_FIRST) : threads;

  return (
    <div className="chat-history" aria-label="Chats about this campaign" role="group">
      <div className="chat-history__head">
        <span className="chat-history__heading">Chats</span>
        <Link href={href("new")} className="chat-history__new" aria-current={openThread === "new" ? "page" : undefined}>
          New chat
        </Link>
      </div>
      {threads === null && !failed && <div className="skeleton" style={{ height: 40 }} />}
      {failed && <p className="chat-history__note">Chats could not load.</p>}
      {threads?.length === 0 && <p className="chat-history__note">No chats yet. Ask a question and it is kept here.</p>}
      {shown && shown.length > 0 && (
        <ul className="chat-history__list">
          {shown.map((thread) => (
            <li key={thread.id}>
              <Link
                href={href(thread.id)} className="chat-link" title={thread.title}
                aria-current={openThread === thread.id ? "page" : undefined}
              >
                <span className="chat-link__title">{thread.title}</span>
                <span className="chat-link__meta">
                  {formatShortDate(thread.createdAt)} · {Math.ceil(thread.messageCount / 2)}{" "}
                  {Math.ceil(thread.messageCount / 2) === 1 ? "question" : "questions"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {threads && threads.length > SHOWN_AT_FIRST && (
        <button type="button" className="chat-history__more" onClick={() => setShowAll((all) => !all)}>
          {showAll ? "Show fewer" : `Show all ${threads.length}`}
        </button>
      )}
    </div>
  );
}
