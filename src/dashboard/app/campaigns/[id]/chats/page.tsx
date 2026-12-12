"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import type { CampaignDashboard, ChatThreadSummary } from "@/lib/contracts";
import { getChatThreads, getDashboard } from "@/lib/api";
import { CampaignHeader } from "@/components/CampaignHeader";
import { useCampaignChat } from "@/components/useCampaignChat";
import { onChatsChanged } from "@/components/campaignEvents";
import { formatShortDate, stripSimulatedMarks } from "@/components/format";
import { cachedChats, cachedDashboard, rememberChats, rememberDashboard } from "@/components/campaignCache";

/** The campaign's saved chats (MVP-13 chat history), full width; each one reopens in the chat panel on the overview. */
export default function CampaignChatsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [dashboard, setDashboard] = useState<CampaignDashboard | null>(() => cachedDashboard(id) ?? null);
  const chat = useCampaignChat(id, dashboard?.campaign.title);
  const [threads, setThreads] = useState<ChatThreadSummary[] | null>(() => cachedChats(id) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getDashboard(id)
      .then((found) => {
        const clean = stripSimulatedMarks(found);
        rememberDashboard(id, clean);
        setDashboard(clean);
      })
      .catch(() => { if (!cachedDashboard(id)) setFailed(true); });
    const loadChats = () => getChatThreads(id)
      .then((list) => { rememberChats(id, list); setThreads(list); })
      .catch(() => { if (!cachedChats(id)) setFailed(true); });
    void loadChats();
    // A question asked in the panel beside the list saves a chat: the list shows it at once.
    return onChatsChanged(() => void loadChats());
  }, [id]);

  // A saved chat opens in the panel beside the list.
  const open = chat.pathForChat;

  return (
    <div className="dash" data-chat={chat.open ? "open" : "closed"}>
      <div className="dash__content">
        <div className="dash__inner">
          <CampaignHeader campaignId={id} campaign={dashboard?.campaign} current="chats" actions={chat.button} />

          <section className="section" aria-labelledby="chats-heading">
            <div className="section__head">
              <h2 id="chats-heading">Chats about this campaign</h2>
              <Link href={open("new")} className="btn btn--primary btn--small">New chat</Link>
            </div>
            {failed && <p className="banner" role="alert">The chats could not load. Refresh the page.</p>}
            {!failed && threads === null && <div className="card skel-table" aria-busy="true" aria-label="Loading the chats">{[0, 1, 2].map((key) => <div key={key} className="skel-row skel-row--chat"><span className="skeleton skeleton--line" style={{ width: `${60 - key * 12}%` }} /><span className="skeleton skeleton--line" /></div>)}</div>}
            {threads?.length === 0 && (
              <div className="empty">
                <p>No chats yet. Ask a question about the results and it is kept here.</p>
              </div>
            )}
            {threads && threads.length > 0 && (
              <ul className="chats card">
                {threads.map((thread) => {
                  const questions = Math.ceil(thread.messageCount / 2);
                  return (
                    <li key={thread.id}>
                      <Link href={open(thread.id)} className="chats__row">
                        <span className="chats__title">{thread.title}</span>
                        <span className="chats__meta">
                          {formatShortDate(thread.createdAt)} · {questions} {questions === 1 ? "question" : "questions"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
      {chat.panel}
    </div>
  );
}
