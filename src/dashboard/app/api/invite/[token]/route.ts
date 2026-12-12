import { NextResponse } from "next/server";
import { TIKTOK_FIELDS_WE_READ, type InviteInfo } from "@/lib/contracts";

export async function GET(_request: Request, _context: { params: Promise<{ token: string }> }) {
  // TODO(Job2): read from db: CampaignInfluencer by inviteToken (404 when unknown).
  const info: InviteInfo = {
    campaignTitle: "Summer push",
    songTitle: "Demo Song",
    artist: "Demo Artist",
    labelName: "Demo Label",
    status: "invited",
    dataWeRead: [...TIKTOK_FIELDS_WE_READ],
  };
  return NextResponse.json(info);
}
