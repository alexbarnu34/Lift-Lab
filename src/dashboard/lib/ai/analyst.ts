import { EvidenceToolbox } from "./analystTools";
import { CampaignEvidence } from "./campaignEvidence";
import { ExplainerRefusedError, type CampaignExplainer, type ExplanationRequest } from "./campaignExplainer";

/**
 * Owner: Job 4. Asks the analyst with its evidence tools; if that path fails for any reason other than a refusal,
 * the same question is answered from the summary alone (the previous chatbot), so the demo never shows an error.
 */
export async function askAnalyst(
  explainer: CampaignExplainer,
  scope: { ownerId: string; campaignId: string; now: Date },
  request: Omit<ExplanationRequest, "toolbox">,
): Promise<string> {
  try {
    const evidence = await CampaignEvidence.open(scope.ownerId, scope.campaignId, scope.now);
    return await explainer.explain({ ...request, toolbox: new EvidenceToolbox(evidence) });
  } catch (error) {
    if (error instanceof ExplainerRefusedError) throw error;
    console.error("Analyst with evidence tools failed; answering from the summary only", error);
    return explainer.explain(request);
  }
}
