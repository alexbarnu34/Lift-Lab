import type { CampaignSummaryForAI } from "@/lib/contracts";

export const EXPLAINER_SYSTEM_PROMPT = [
  "You explain the stored results of one campaign. You never compute numbers.",
  "Use only numbers that appear in the summary you are given.",
  "Name the source of every number (kworb, chartex, tiktok or simulated).",
  "Say when data is simulated.",
  'When the lift range includes 0, say "no clear effect".',
  'Never say "this video made X streams": we report campaign lift with a range, not per-clip streams.',
].join("\n");

export interface CampaignExplainer {
  explain(summary: CampaignSummaryForAI, question: string, quotedVerdictBox?: string): Promise<string>;
}

export class FakeCampaignExplainer implements CampaignExplainer {
  async explain(summary: CampaignSummaryForAI, question: string, quotedVerdictBox?: string): Promise<string> {
    const quote = quotedVerdictBox ? `You asked about: "${quotedVerdictBox}". ` : "";
    const simulatedNote = summary.sources.includes("simulated") ? " This data is simulated." : "";
    const lift = summary.lift;
    const liftText = !lift
      ? "There is no lift estimate yet."
      : lift.noClearEffect
        ? `There is no clear effect: the range ${lift.low} to ${lift.high} extra streams per day includes 0 (source: ${lift.source}).`
        : `The estimated lift is ${lift.extraStreamsPerDay} extra streams per day, range ${lift.low} to ${lift.high} (source: ${lift.source}).`;
    return `${quote}Question: "${question}". Campaign "${summary.campaign.title}": ${summary.influencers.joined} influencers joined, ${summary.influencers.invited} invited. ${liftText}${simulatedNote}`;
  }
}

export class LlmCampaignExplainer implements CampaignExplainer {
  async explain(): Promise<string> {
    // TODO(Job4): call the LLM with EXPLAINER_SYSTEM_PROMPT + the summary as context.
    throw new Error("not implemented: TODO(Job4) LlmCampaignExplainer");
  }
}

export function createCampaignExplainer(): CampaignExplainer {
  return process.env.LLM_API_KEY ? new LlmCampaignExplainer() : new FakeCampaignExplainer();
}
