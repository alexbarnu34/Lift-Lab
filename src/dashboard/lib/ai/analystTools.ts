import type Anthropic from "@anthropic-ai/sdk";
import { InvalidRequestError } from "@/lib/errors";
import type { AnalystToolbox } from "./campaignExplainer";
import type { CampaignEvidence, Phase } from "./campaignEvidence";

/**
 * Owner: Job 4. The tools the analyst chatbot may call. All are read-only and backed by CampaignEvidence,
 * so every number the model quotes was computed by our code from stored rows and carries its source.
 */

const COUNTRY = {
  type: "string",
  description: "Two-letter country code, e.g. RO (Romania, the market the verdict is about), DE, GB.",
} as const;
const DATE = { type: "string", description: "Date as YYYY-MM-DD (inclusive)." } as const;

export const ANALYST_TOOLS = [
  {
    name: "get_daily_streams",
    description:
      "Daily Spotify streams of the campaign song in one country, from 14 days before the campaign start to today. " +
      "Each day has: phase (before | during | after the campaign), streams, expectedWithoutCampaign (what the matched control songs " +
      "say the song would have streamed anyway; null when no comparison is available), extraStreams (streams minus expected, campaign days only), " +
      "chartRank, unusualJump (the chart model flagged a day-to-day jump larger than usual) and tiktokViews (that day's views in this country only; never add them up). Missing days are missing, never zero.",
    input_schema: {
      type: "object",
      properties: {
        country: COUNTRY,
        phase: { type: "string", enum: ["before", "during", "all"], description: "Which days to return." },
      },
      required: ["country", "phase"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "compare_periods",
    description:
      "Averages for two date windows in one country: average streams, average expected streams, average and total extra streams, " +
      "unusual-jump days, and the change in average streams from the first window to the second. " +
      "Use it for any before/after or week-to-week comparison instead of calculating yourself.",
    input_schema: {
      type: "object",
      properties: { country: COUNTRY, firstFrom: DATE, firstTo: DATE, secondFrom: DATE, secondTo: DATE },
      required: ["country", "firstFrom", "firstTo", "secondFrom", "secondTo"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "get_control_songs",
    description:
      "The control songs the lift is measured against (Romania), why each was chosen, and how each one moved: average daily streams " +
      "in the 14 days before the start versus during the campaign, with the change in percent. The campaign song's own movement is included. " +
      "A control that rose sharply on its own pulls the expected line up and makes the measured lift smaller.",
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    name: "get_posting_days",
    description:
      "The campaign's TikTok posting days: posts per day, views so far on those posts, and the stored waves with their timing check " +
      "(followed = streams rose in the 3 days after compared with the 3 days before; came_first = streams were already rising; no_change). " +
      "totalViewsOnCampaignPosts is the same total verdict box 1 uses. Views are social reach, never streams.",
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    strict: true,
  },
  {
    name: "rerun_lift_without_control",
    description:
      "What-if check (chart campaigns only): re-runs the Romanian lift calculation with one control song left out; the analysis picks the " +
      "next best match in its place. Returns the original and the re-run lift (extra streams per day with low-high range) and the controls used. " +
      "Use it when a control song moved a lot on its own. The stored verdict does not change. If Romania has no ready estimate " +
      "(status other than ready), the stored lift came from another country and this re-run cannot check it.",
    input_schema: {
      type: "object",
      properties: { songId: { type: "string", description: "A control song id from get_control_songs." } },
      required: ["songId"],
      additionalProperties: false,
    },
    strict: true,
  },
] satisfies Anthropic.Tool[];

export type AnalystToolName = (typeof ANALYST_TOOLS)[number]["name"];

/** Runs one tool call. Throws InvalidRequestError for bad input, which the loop reports back to the model as a tool error. */
export async function runAnalystTool(evidence: CampaignEvidence, name: string, input: unknown): Promise<unknown> {
  const args = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case "get_daily_streams":
      return evidence.dailyStreams(countryOf(args), phaseOf(args.phase));
    case "compare_periods":
      return evidence.comparePeriods(
        countryOf(args),
        { from: text(args.firstFrom, "firstFrom"), to: text(args.firstTo, "firstTo") },
        { from: text(args.secondFrom, "secondFrom"), to: text(args.secondTo, "secondTo") },
      );
    case "get_control_songs":
      return evidence.controlSongs();
    case "get_posting_days":
      return evidence.postingDays();
    case "rerun_lift_without_control":
      return evidence.liftWithoutControl(text(args.songId, "songId"));
    default:
      throw new InvalidRequestError(`Unknown tool ${name}`);
  }
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new InvalidRequestError(`${field} is required`);
  return value.trim();
}

function countryOf(args: Record<string, unknown>): string {
  return text(args.country, "country").toUpperCase();
}

function phaseOf(value: unknown): Phase | "all" {
  if (value === "before" || value === "during" || value === "all") return value;
  throw new InvalidRequestError("phase must be before, during or all");
}

/** The production toolbox: the tools run against one campaign's stored evidence. */
export class EvidenceToolbox implements AnalystToolbox {
  constructor(private readonly evidence: CampaignEvidence) {}

  run(name: string, input: unknown): Promise<unknown> {
    return runAnalystTool(this.evidence, name, input);
  }
}
