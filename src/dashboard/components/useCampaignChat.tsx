"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChatPanel } from "./ChatPanel";

/**
 * The campaign's chat panel, shared by every campaign page (overview, cities, chats): the "Ask about this campaign"
 * button, the panel itself, and ?chat=<id> / ?chat=new in the address to reopen a saved chat or start one.
 */
export function useCampaignChat(campaignId: string, campaignTitle: string | undefined) {
  const router = useRouter();
  const pathname = usePathname();
  const chatParam = useSearchParams().get("chat");
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [quoted, setQuoted] = useState<string | undefined>();
  // A new key remounts the panel only when a chat is picked, not when one is saved.
  const [thread, setThread] = useState<{ id?: string; key: number }>({ key: 0 });
  const handledParam = useRef<string | null>(null);

  useEffect(() => {
    if (!chatParam || chatParam === handledParam.current) return;
    handledParam.current = chatParam;
    setThread((previous) => ({ id: chatParam === "new" ? undefined : chatParam, key: previous.key + 1 }));
    setStarted(true);
    setOpen(true);
  }, [chatParam]);

  function openPanel() {
    setStarted(true);
    setOpen(true);
  }

  function rememberChat(threadId: string) {
    if (handledParam.current === threadId) return;
    handledParam.current = threadId;
    router.replace(`${pathname}?chat=${threadId}`, { scroll: false });
  }

  function startNewChat() {
    router.replace(`${pathname}?chat=new`, { scroll: false });
  }

  /** Opens the panel with a verdict box quoted, for "Reply". */
  function reply(quotedText: string) {
    setQuoted(quotedText);
    openPanel();
  }

  const button = (
    <button
      type="button" className="btn btn--secondary" aria-expanded={open} aria-controls="campaign-chat"
      onClick={() => (open ? setOpen(false) : openPanel())}
    >
      {open ? "Close chat" : "Ask about this campaign"}
    </button>
  );

  // Mounted on first open and kept while closed, so the conversation survives closing the panel.
  const panel = started ? (
    <div id="campaign-chat" className="chat-slot" hidden={!open}>
      <ChatPanel
        key={`${campaignId}:${thread.key}`} campaignId={campaignId} campaignTitle={campaignTitle ?? "This campaign"}
        threadId={thread.id} onThreadSaved={rememberChat} onNewChat={startNewChat}
        quotedVerdictBox={quoted} onClearQuote={() => setQuoted(undefined)} onClose={() => setOpen(false)}
      />
    </div>
  ) : null;

  return { open, button, panel, reply, pathForChat: (threadId: string) => `${pathname}?chat=${threadId}` };
}
