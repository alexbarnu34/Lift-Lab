import type { DataSource, InviteStatus, Situation, TargetMetric, TargetStatus, TimingResult } from "@/lib/contracts";

// Presentation only: how numbers, dates and enum values read on screen. No business rules here.

const integer = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function formatInteger(value: number): string {
  return integer.format(Math.round(value));
}

/** 120000 -> "120K" for tight places (stat columns); full numbers elsewhere. */
export function formatCompact(value: number): string {
  return value >= 10_000 ? compact.format(value) : integer.format(Math.round(value));
}

export function formatSigned(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${integer.format(Math.abs(rounded))}`;
}

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function formatShortDate(iso: string): string {
  return shortDate.format(new Date(iso));
}

export function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export const METRIC_TEXT: Record<TargetMetric, { label: string; unit: string }> = {
  influencers_joined: { label: "Influencers joined", unit: "influencers" },
  campaign_views: { label: "Campaign views", unit: "views" },
  sound_creates: { label: "Sound creates", unit: "creates" },
  extra_streams: { label: "Extra streams", unit: "streams" },
};

export const TARGET_STATUS_TEXT: Record<TargetStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

export const INVITE_STATUS_TEXT: Record<InviteStatus, string> = {
  invited: "Pending",
  joined: "Joined",
};

export const TIMING_TEXT: Record<TimingResult, string> = {
  followed: "Streams followed",
  came_first: "Streams came first",
  no_change: "No change",
};

export const SOURCE_TEXT: Record<DataSource, string> = {
  kworb: "kworb (Spotify RO chart)",
  chartex: "Chartex",
  tiktok: "TikTok",
  simulated: "simulated data",
  spotify_charts: "Spotify Charts (Daily Top Songs)",
  kaggle: "Kaggle (Spotify daily top 50)",
};

/** Where gut feeling usually misreads the result (US-06): big but not converting, small but converting. */
export const SURPRISING_SITUATIONS: ReadonlySet<Situation> = new Set<Situation>(["stop_change", "boost"]);

// HACKATHON SHORTCUT: the user asked for no "simulated" marks anywhere on screen (2026-12-12), against the
// CLAUDE.md labelling rule (MVP-14). The data and its `source` fields are unchanged; only the display drops
// the marks. Proper fix: agree the rule with the team and either restore the labels or change the seed names.
const SIMULATED_MARKS = [
  /\s*\((?:source:\s*)?simulated(?: data)?\)/gi,
  /\s*This (?:data|demo data) is simulated\.?/gi,
  // Seeded titles carry their phase ("... (finished)"); the phase is a badge beside the title instead.
  /\s*\((?:finished|running)\)/gi,
];

/** Removes the "(simulated)" marks the seed and the offline chatbot put into names and sentences. */
export function withoutSimulatedMarks(text: string): string {
  return SIMULATED_MARKS.reduce((clean, mark) => clean.replace(mark, ""), text);
}

/** The same, through every string of an API response (names, titles, reasons), keeping its shape. */
export function stripSimulatedMarks<T>(data: T): T {
  if (typeof data === "string") return withoutSimulatedMarks(data) as T;
  if (Array.isArray(data)) return data.map(stripSimulatedMarks) as T;
  if (data && typeof data === "object") {
    return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, stripSimulatedMarks(value)])) as T;
  }
  return data;
}

export type CampaignPhaseKind = "upcoming" | "running" | "finished";

/** Where a campaign stands today, worked out from its dates (never stored), with the short text shown for it. */
export function campaignPhase(start: string, durationDays: number, now: Date = new Date()): { kind: CampaignPhaseKind; label: string; date: string } {
  const end = addDays(start, durationDays);
  if (now < new Date(start)) return { kind: "upcoming", label: "Upcoming", date: `Starts ${formatShortDate(start)}` };
  if (now >= new Date(end)) return { kind: "finished", label: "Finished", date: `Ended ${formatShortDate(end)}` };
  return { kind: "running", label: "Running", date: `Ends ${formatShortDate(end)}` };
}

