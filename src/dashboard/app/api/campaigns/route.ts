import { NextResponse } from "next/server";
import type { CampaignListItem, CreateCampaignRequest, CreateCampaignResponse } from "@/lib/contracts";
import { simulated_campaigns } from "@/lib/mock/fixtures";

export async function GET() {
  // TODO(Job2): read from db (campaigns of the logged-in label).
  return NextResponse.json<CampaignListItem[]>(simulated_campaigns);
}

export async function POST(request: Request) {
  const body = (await request.json()) as CreateCampaignRequest;
  // TODO(Job2): write to db: Song, Campaign, 4 CampaignTarget, Influencer + CampaignInfluencer with real inviteToken.
  const response: CreateCampaignResponse = {
    campaignId: "demo-new",
    hashtag: "#liftlab_new",
    inviteLinks: body.influencerEmails.map((email, index) => ({ email, url: `/invite/fake-token-${index + 1}` })),
  };
  return NextResponse.json(response);
}
