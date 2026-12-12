import { NextResponse } from "next/server";
import type { CampaignDetail } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { getCampaign } from "@/lib/campaigns";
import { toErrorResponse } from "@/lib/errors";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser();
    const { id } = await context.params;
    return NextResponse.json<CampaignDetail>(await getCampaign(user.id, id));
  } catch (error) {
    return toErrorResponse(error);
  }
}
