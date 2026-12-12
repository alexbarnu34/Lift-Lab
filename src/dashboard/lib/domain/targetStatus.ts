import type { TargetStatus } from "@/lib/contracts";

/** Status is calculated, never stored. null = no data yet. */
export function calculateTargetStatus(goal: number, current: number | null): TargetStatus {
  if (current === null) return "not_started";
  return current >= goal ? "completed" : "in_progress";
}
