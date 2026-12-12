// Influencer invites. markInviteJoined is called server-side by Job 4's TikTok callback.
import { db } from "./db";

// Shown on the consent screen. Must match the fields Job 4 requests from TikTok
// (Login Kit user.info.basic + Display API video.list). Job 4: confirm against the TikTok docs.
export const TIKTOK_FIELDS_WE_READ: string[] = [
  "Your TikTok ID (open_id) and display name",
  "For your videos: ID, post date, description, share link",
  "For your videos: view, like, comment and share counts",
];

export class InviteNotFoundError extends Error {
  constructor(token: string) {
    super(`No invite with token ${token}`);
    this.name = "InviteNotFoundError";
  }
}

export async function markInviteJoined(token: string, tiktokOpenId: string, displayName: string): Promise<void> {
  const invite = await db.campaignInfluencer.findUnique({ where: { inviteToken: token } });
  if (!invite) throw new InviteNotFoundError(token);
  await db.$transaction([
    db.influencer.update({
      where: { id: invite.influencerId },
      data: { tiktokOpenId, displayName },
    }),
    db.campaignInfluencer.update({
      where: { id: invite.id },
      data: { status: "joined", joinedAt: invite.joinedAt ?? new Date() },
    }),
  ]);
}
