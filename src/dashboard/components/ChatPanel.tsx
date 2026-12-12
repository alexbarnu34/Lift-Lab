"use client";

import { useState, type FormEvent } from "react";
import { sendChat } from "@/lib/api";

interface ChatPanelProps {
  campaignId: string;
  quotedVerdictBox?: string;
}

interface ChatLine { role: "user" | "assistant"; text: string }

// TODO(Job1): style. TODO(Job4): chat history under campaigns (cut first if time is short).
export function ChatPanel({ campaignId, quotedVerdictBox }: ChatPanelProps) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get("message"));
    form.reset();
    setLines((previous) => [...previous, { role: "user", text: message }]);
    const response = await sendChat({ campaignId, threadId, message, quotedVerdictBox });
    setThreadId(response.threadId);
    setLines((previous) => [...previous, { role: "assistant", text: response.answer }]);
  }

  return (
    <aside>
      <h2>Ask about this campaign</h2>
      {quotedVerdictBox && <blockquote>{quotedVerdictBox}</blockquote>}
      <ul>
        {lines.map((line, index) => (
          <li key={index}><strong>{line.role}:</strong> {line.text}</li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <input name="message" required />
        <button type="submit">Send</button>
      </form>
    </aside>
  );
}
