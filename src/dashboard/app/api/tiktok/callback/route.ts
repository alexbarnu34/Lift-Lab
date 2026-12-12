import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { exchangeCode, listVideosSince, readTikTokConfig, type TikTokToken } from "../_lib/tiktokClient";
import { finishPendingLogin, OAuthStateError } from "../_lib/oauthState";
import { saveVideoStats, selectCampaignVideos } from "../_lib/videoStats";

/**
 * GET /api/tiktok/callback (Job 4): TikTok redirects here after the influencer approves (or cancels).
 * Trades the code for a token, links the TikTok account to the invite, then stores the stats of the
 * influencer's videos that carry the campaign hashtag. The access token is used once and never stored.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;

  let inviteToken: string;
  try {
    inviteToken = (await finishPendingLogin(params.get("state"))).inviteToken;
  } catch (error) {
    if (error instanceof OAuthStateError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  const invitePage = (suffix: string) => new URL(`/invite/${encodeURIComponent(inviteToken)}${suffix}`, request.url);

  // The influencer cancelled, or TikTok refused (e.g. account not added as a sandbox target user).
  if (params.get("error")) {
    console.warn("TikTok login refused", params.get("error"), params.get("error_description"));
    return NextResponse.redirect(invitePage("?error=tiktok_denied"));
  }
  const config = readTikTokConfig();
  const code = params.get("code");
  if (!config || !code) return NextResponse.redirect(invitePage("?error=tiktok_failed"));

  try {
    const token = await exchangeCode(config, code);
    const invite = await db.campaignInfluencer.findUnique({
      where: { inviteToken },
      include: { campaign: { select: { id: true, hashtag: true, start: true } } },
    });
    if (!invite) return NextResponse.redirect(invitePage("?error=unknown_invite"));

    await db.influencer.update({ where: { id: invite.influencerId }, data: { tiktokOpenId: token.openId } });
    // TODO(Job2): mark this CampaignInfluencer as joined (status + joinedAt) with Job 2's invite helper (task 2.6).

    await importVideoStats(token, invite.campaign, invite.influencerId);
    return NextResponse.redirect(invitePage("/joined"));
  } catch (error) {
    console.error("TikTok callback failed", error);
    return NextResponse.redirect(invitePage("?error=tiktok_failed"));
  }
}

/**
 * Best effort: the join must not fail because the video list does (the Display API may be limited in the
 * sandbox). The demo then shows the seeded videos instead (work split 4.3).
 */
async function importVideoStats(
  token: TikTokToken,
  campaign: { id: string; hashtag: string; start: Date },
  influencerId: string,
): Promise<void> {
  if (!token.grantedScopes.includes("video.list")) {
    console.warn("TikTok user did not grant video.list; no video stats imported");
    return;
  }
  try {
    const videos = await listVideosSince(token.accessToken, campaign.start);
    const campaignVideos = selectCampaignVideos(videos, campaign.hashtag);
    await saveVideoStats(campaign.id, influencerId, campaignVideos, new Date());
    console.info(`TikTok: ${campaignVideos.length} of ${videos.length} videos carry ${campaign.hashtag}`);
  } catch (error) {
    console.error("TikTok video stats import failed", error);
  }
}
