import { NextResponse } from "next/server";
import type { CampaignListItem, CreateCampaignRequest, CreateCampaignResponse } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { createCampaign, listCampaigns } from "@/lib/campaigns";
import { createInviteMailer } from "@/lib/email";
import { InvalidRequestError, toErrorResponse } from "@/lib/errors";

export async function GET() {
  try {
    const user = await requireSessionUser();
    return NextResponse.json<CampaignListItem[]>(await listCampaigns(user.id));
  } catch (error) {
    return toErrorResponse(error);
  }
}

async function readBody(request: Request): Promise<CreateCampaignRequest> {
  try {
    return (await request.json()) as CreateCampaignRequest;
  } catch {
    throw new InvalidRequestError("Body must be JSON");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    // APP_BASE_URL wins so invite links point at the public URL; the request origin covers local dev and preview deploys.
    const appBaseUrl = process.env.APP_BASE_URL || new URL(request.url).origin;
    const response = await createCampaign(user, await readBody(request), appBaseUrl, createInviteMailer());
    return NextResponse.json<CreateCampaignResponse>(response, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
