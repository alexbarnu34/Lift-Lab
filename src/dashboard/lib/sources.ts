import type { DataSource } from "@/lib/contracts";
import { db } from "@/lib/db";

/** One label for numbers built from several rows: simulated wins, so the UI never hides that part of a number is simulated. */
export function combineSources(sources: DataSource[], fallback: DataSource): DataSource {
  if (sources.includes("simulated")) return "simulated";
  return sources[0] ?? fallback;
}

/** Where the campaign song's streams came from: the lift is computed from them, so it carries the same source. */
export async function findStreamSource(songId: string, isSeeded: boolean): Promise<DataSource> {
  const latest = await db.dailyStream.findFirst({ where: { songId }, orderBy: { date: "desc" }, select: { source: true } });
  return latest?.source ?? (isSeeded ? "simulated" : "kworb");
}
