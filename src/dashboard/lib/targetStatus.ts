// Target status is a rule of the marketer's view, so it lives here and is never stored.
import type { CampaignPhase, CampaignTimeline, IsoDate, TargetStatus } from "./contracts";

const DAY_MS = 24 * 60 * 60 * 1000;

function toIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function buildTimeline(start: Date, durationDays: number, now: Date = new Date()): CampaignTimeline {
  const startDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const rawElapsed = Math.floor((today - startDay) / DAY_MS) + 1;
  const daysElapsed = Math.min(Math.max(rawElapsed, 0), durationDays);
  return {
    start: toIsoDate(new Date(startDay)),
    end: toIsoDate(new Date(startDay + (durationDays - 1) * DAY_MS)),
    today: toIsoDate(new Date(today)),
    daysElapsed,
    durationDays,
    phase: phaseOf(rawElapsed, durationDays),
  };
}

function phaseOf(rawElapsed: number, durationDays: number): CampaignPhase {
  if (rawElapsed <= 0) return "upcoming";
  if (rawElapsed > durationDays) return "ended";
  return "running";
}

export function targetStatus(current: number, goal: number, phase: CampaignPhase): TargetStatus {
  if (goal > 0 && current >= goal) return "completed";
  if (phase === "upcoming" || current <= 0) return "not_started";
  return "in_progress";
}
