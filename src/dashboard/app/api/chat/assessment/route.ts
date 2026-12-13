import { NextResponse } from "next/server";
import type { VerdictAssessment, VerdictAssessmentRequest } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { InvalidRequestError, toErrorResponse } from "@/lib/errors";
import { ExplainerRefusedError } from "@/lib/ai/campaignExplainer";
import { assessVerdict } from "@/lib/ai/verdictAssessment";

// Tool rounds (evidence reads + model calls) need more than the default function time on Vercel.
export const maxDuration = 90;

/** POST /api/chat/assessment (Job 4): the analyst's text for verdict box 3, written once per verdict and then reused. */
export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = (await request.json()) as Partial<VerdictAssessmentRequest>;
    if (!body.campaignId) throw new InvalidRequestError("campaignId is required");
    if (body.kind !== "intermediate" && body.kind !== "final") throw new InvalidRequestError("kind must be intermediate or final");
    return NextResponse.json<VerdictAssessment>(await assessVerdict(user.id, body.campaignId, body.kind, new Date()));
  } catch (error) {
    if (error instanceof ExplainerRefusedError) return NextResponse.json({ error: error.message }, { status: 422 });
    try {
      return toErrorResponse(error); // not logged in, bad request, campaign or verdict not found
    } catch {
      console.error("POST /api/chat/assessment failed", error);
      return NextResponse.json({ error: "The analyst could not write this right now." }, { status: 502 });
    }
  }
}
