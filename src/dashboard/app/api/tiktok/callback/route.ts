import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("state") ?? "";
  // TODO(Job4): exchange the code for a token, read the open id, then mark the CampaignInfluencer (by token) as joined.
  return NextResponse.redirect(new URL(`/invite/${encodeURIComponent(token)}/joined`, request.url));
}
