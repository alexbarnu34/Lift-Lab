import type { VerdictView } from "@/lib/contracts";
import { SITUATION_TEXT } from "@/lib/domain/situation";
import { SimulatedTag } from "./SimulatedTag";

interface VerdictBoxesProps {
  verdict: VerdictView;
  onReply: (quotedText: string) => void;
}

// TODO(Job1): style. Each box has a small "reply" button that quotes the box in the chat.
export function VerdictBoxes({ verdict, onReply }: VerdictBoxesProps) {
  const { conversion } = verdict;
  const situation = SITUATION_TEXT[verdict.situation];
  const conversionText = conversion.noClearEffect
    ? `No clear effect (range ${conversion.low} to ${conversion.high} extra streams per day)`
    : `${conversion.extraStreamsPerDay} extra streams per day (range ${conversion.low} to ${conversion.high})`;
  const recommendationText = `${situation.label}: ${verdict.recommendation}`;

  return (
    <section className="boxes">
      <article className="box">
        <h3>Social size</h3>
        <p>{verdict.socialSize}</p>
        <button onClick={() => onReply(verdict.socialSize)}>reply</button>
      </article>
      <article className="box">
        <h3>Conversion</h3>
        <p>{conversionText}<SimulatedTag source={conversion.source} /></p>
        <button onClick={() => onReply(conversionText)}>reply</button>
      </article>
      <article className="box">
        <h3>Recommendation</h3>
        <p>{recommendationText}</p>
        <button onClick={() => onReply(recommendationText)}>reply</button>
      </article>
    </section>
  );
}
