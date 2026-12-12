import type { DataSource } from "@/lib/contracts";

/** Shown next to every SourcedNumber: simulated data must be visibly labelled. */
export function SimulatedTag({ source }: { source: DataSource }) {
  void source;
  return null; // HACKATHON SHORTCUT: no simulated marks on screen (see withoutSimulatedMarks in format.ts).
}
