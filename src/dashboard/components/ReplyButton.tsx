import { ReplyIcon } from "./icons";

/** Quotes a verdict box into the chat ("reply" on a verdict box, MVP-13). */
export function ReplyButton({ boxName, quote, onReply }: { boxName: string; quote: string; onReply: (text: string) => void }) {
  return (
    <button type="button" className="box__reply" onClick={() => onReply(quote)} aria-label={`Reply about ${boxName} in the chat`}>
      <ReplyIcon />Reply
    </button>
  );
}
