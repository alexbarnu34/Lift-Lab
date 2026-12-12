import { NextResponse } from "next/server";
import type { CampaignGeoLiftView } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { toErrorResponse } from "@/lib/errors";
import { getCampaignGeoLift } from "@/lib/geolift";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser();
    const { id } = await context.params;
    return NextResponse.json<CampaignGeoLiftView>(await getCampaignGeoLift(user.id, id));
  } catch (error) {
    return toErrorResponse(error);
  }
}
