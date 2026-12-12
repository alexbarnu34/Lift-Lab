import type { TargetCard as TargetCardView } from "@/lib/contracts";
import { SimulatedTag } from "./SimulatedTag";

// TODO(Job1): style, progress bar, status colours.
export function TargetCard({ target }: { target: TargetCardView }) {
  return (
    <article className="card">
      <h3>{target.metric}</h3>
      <p>
        {target.current.value ?? "no data"} / {target.goal}
        <SimulatedTag source={target.current.source} />
      </p>
      <p>Status: {target.status}</p>
    </article>
  );
}
