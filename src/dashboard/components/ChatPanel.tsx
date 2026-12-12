"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatThreadView } from "@/lib/contracts";
import { getChatThread, sendChat } from "@/lib/api";
import { announceChatsChanged } from "./campaignEvents";
import { CloseIcon, SendIcon } from "./icons";

interface ChatPanelProps {
  campaignId: string;
  campaignTitle: string;
  /** The campaign runs on seeded demo data (MVP-14). */
  isSimulated: boolean;
  /** A saved chat to reopen; none starts a new one. */
  threadId?: string;
  onThreadSaved: (threadId: string) => void;
  onNewChat: () => void;
  quotedVerdictBox?: string;
  onClearQuote: () => void;
  onClose: () => void;
}

type ChatLine =
  | { id: number; role: "user"; text: string; quote?: string }
  | { id: number; role: "assistant"; text: string; usedSimulatedData: boolean }
  | { id: number; role: "error"; text: string; retry: { message: string; quote?: string; questionId: number } };

// Recognition over recall: the questions a marketer asks first, one tap away.
const SUGGESTED_QUESTIONS = [
  "How is the analysis going?",
  "Is the campaign turning into streams?",
  "What should I do with the budget next?",
];

const MAX_MESSAGE_LENGTH = 2000;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Typewriter: the answer is written out quickly (at most ~1.2s), once; reduced motion shows it whole. */
function TypedText({ text, onDone }: { text: string; onDone: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(text.length);
      onDone();
      return;
    }
    const duration = Math.min(1200, text.length * 14);
    const startedAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      setShown(Math.round(text.length * t));
      if (t < 1) frame = requestAnimationFrame(step);
      else onDone();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return <>{text.slice(0, shown)}</>;
}

// Saved answers come back without the per-answer flag; the label then comes from the campaign (isSimulated).
function linesFromThread(thread: ChatThreadView, firstId: number): ChatLine[] {
  return thread.messages.map((message, index) => message.role === "user"
    ? { id: firstId + index, role: "user", text: message.content, quote: message.quotedVerdictBox ?? undefined }
    : { id: firstId + index, role: "assistant", text: message.content, usedSimulatedData: false });
}

export function ChatPanel({
  campaignId, campaignTitle, isSimulated, threadId: savedThreadId, onThreadSaved, onNewChat, quotedVerdictBox, onClearQuote, onClose,
}: ChatPanelProps) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>(savedThreadId);
  const [history, setHistory] = useState<"none" | "loading" | "failed">(savedThreadId ? "loading" : "none");
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [typingId, setTypingId] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const nextId = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus goes to the input when the panel opens and when a verdict box is quoted.
  useEffect(() => { inputRef.current?.focus(); }, [quotedVerdictBox]);

  useEffect(() => {
    if (!savedThreadId) return;
    let cancelled = false;
    getChatThread(savedThreadId)
      .then((thread) => {
        if (cancelled) return;
        setLines(linesFromThread(thread, nextId.current));
        nextId.current += thread.messages.length;
        setHistory("none");
      })
      .catch(() => { if (!cancelled) setHistory("failed"); });
    return () => { cancelled = true; };
  }, [savedThreadId]);

  useEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTo({ top: body.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [lines, waiting]);

  async function ask(message: string, quote?: string) {
    const text = message.trim();
    if (!text || waiting) return;
    // Optimistic update: the question shows at once, before the answer comes back.
    const questionId = nextId.current++;
    setLines((previous) => [...previous, { id: questionId, role: "user", text, quote }]);
    setDraft("");
    onClearQuote();
    setWaiting(true);
    try {
      const response = await sendChat({ campaignId, threadId, message: text, quotedVerdictBox: quote });
      const id = nextId.current++;
      setThreadId(response.threadId);
      onThreadSaved(response.threadId);
      announceChatsChanged();
      setTypingId(id);
      setLines((previous) => [...previous, { id, role: "assistant", text: response.answer, usedSimulatedData: response.usedSimulatedData }]);
      setAnnouncement(response.answer);
    } catch {
      setLines((previous) => [...previous, {
        id: nextId.current++, role: "error",
        text: "The assistant could not answer right now.", retry: { message: text, quote, questionId },
      }]);
    } finally {
      setWaiting(false);
    }
  }

  function retry(line: Extract<ChatLine, { role: "error" }>) {
    setLines((previous) => previous.filter((item) => item.id !== line.id && item.id !== line.retry.questionId));
    void ask(line.retry.message, line.retry.quote);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(draft, quotedVerdictBox);
  }

  return (
    <aside className="chat" aria-labelledby="chat-title" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
      <header className="chat__head">
        <div className="chat__heading">
          <h2 className="chat__title" id="chat-title">Ask about this campaign</h2>
          <p className="chat__sub">{campaignTitle}</p>
        </div>
        <div className="chat__actions">
          {(lines.length > 0 || threadId) && (
            <button type="button" className="btn btn--secondary btn--small" onClick={onNewChat}>New chat</button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close chat"><CloseIcon /></button>
        </div>
      </header>

      <div className="chat__body" ref={bodyRef}>
        {history === "loading" ? (
          <div className="chat__welcome" aria-busy="true">
            <div className="skeleton" style={{ height: 56 }} />
            <div className="skeleton" style={{ height: 88 }} />
          </div>
        ) : history === "failed" ? (
          <div className="chat__welcome">
            <p>This chat could not load. Start a new one, or pick it again from the sidebar.</p>
            <button type="button" className="btn btn--secondary btn--small" onClick={onNewChat}>New chat</button>
          </div>
        ) : lines.length === 0 && !waiting ? (
          <div className="chat__welcome">
            <p>Answers come only from the numbers stored for this campaign, and each one names its source.</p>
            <div className="suggestions">
              {SUGGESTED_QUESTIONS.map((question) => (
                <button key={question} type="button" className="suggestion" onClick={() => ask(question, quotedVerdictBox)}>
                  {question}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="chat__log">
            {lines.map((line) => {
              if (line.role === "user") {
                return (
                  <li key={line.id} className="msg msg--user">
                    {line.quote && <blockquote className="msg__quote">{line.quote}</blockquote>}
                    <p className="msg__bubble">{line.text}</p>
                  </li>
                );
              }
              if (line.role === "assistant") {
                return (
                  <li key={line.id} className="msg msg--assistant">
                    <p className="msg__bubble" aria-hidden={typingId === line.id ? true : undefined}>
                      {typingId === line.id ? <TypedText text={line.text} onDone={() => setTypingId(null)} /> : line.text}
                    </p>
                    {(line.usedSimulatedData || isSimulated) && <p className="msg__meta">Based on simulated demo data</p>}
                  </li>
                );
              }
              return (
                <li key={line.id} className="msg msg--assistant">
                  <p className="msg__bubble msg__bubble--error">{line.text}</p>
                  <button type="button" className="btn btn--secondary btn--small" onClick={() => retry(line)}>Try again</button>
                </li>
              );
            })}
            {waiting && (
              <li className="typing" aria-label="The assistant is writing"><span /><span /><span /></li>
            )}
          </ol>
        )}
        <p className="visually-hidden" aria-live="polite">{announcement}</p>
      </div>

      <form className="composer" onSubmit={submit}>
        {quotedVerdictBox && (
          <div className="composer__quote">
            <span><span className="composer__quote-label">Replying to</span> {quotedVerdictBox}</span>
            <button type="button" onClick={onClearQuote} aria-label="Remove the quoted box"><CloseIcon /></button>
          </div>
        )}
        <div className="composer__row">
          <label className="visually-hidden" htmlFor="chat-message">Your question</label>
          <input
            ref={inputRef} className="input" id="chat-message" name="message" autoComplete="off"
            placeholder="Ask about the results" maxLength={MAX_MESSAGE_LENGTH}
            value={draft} onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="btn btn--primary" disabled={waiting || !draft.trim()} aria-label="Send">
            <SendIcon />
          </button>
        </div>
      </form>
    </aside>
  );
}
