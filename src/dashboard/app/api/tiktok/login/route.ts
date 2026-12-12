import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildAuthorizeUrl, readTikTokConfig } from "../_lib/tiktokClient";
import { startPendingLogin } from "../_lib/oauthState";

/** GET /api/tiktok/login?token=<inviteToken> (Job 4): sends the influencer to TikTok's consent page. */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token) return NextResponse.json({ error: "Missing invite token" }, { status: 400 });

  const config = readTikTokConfig();
  if (!config) {
    // HACKATHON SHORTCUT: without TikTok keys (local work, walking skeleton) the login is skipped.
    // Proper fix: none needed on Vercel, where the keys are set.
    return NextResponse.redirect(new URL(`/invite/${encodeURIComponent(token)}/joined`, request.url));
  }

  const invite = await db.campaignInfluencer.findUnique({ where: { inviteToken: token }, select: { status: true } });
  if (!invite) return NextResponse.json({ error: "Unknown invite link" }, { status: 404 });

  const pending = await startPendingLogin(token);
  return NextResponse.redirect(buildAuthorizeUrl(config, pending.state));
}
