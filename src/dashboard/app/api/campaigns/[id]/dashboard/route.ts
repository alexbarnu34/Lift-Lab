import { NextResponse } from "next/server";
import type { CampaignDashboard } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { getCampaignDashboard } from "@/lib/dashboard";
import { toErrorResponse } from "@/lib/errors";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser();
    const { id } = await context.params;
    return NextResponse.json<CampaignDashboard>(await getCampaignDashboard(user.id, id, new Date()));
  } catch (error) {
    return toErrorResponse(error);
  }
}
