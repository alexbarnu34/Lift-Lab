import type { DataSource } from "@/lib/contracts";

/** Shown next to every SourcedNumber: simulated data must be visibly labelled. */
export function SimulatedTag({ source }: { source: DataSource }) {
  if (source !== "simulated") return null;
  return <span className="simulated-tag">simulated data</span>;
}
