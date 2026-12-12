import { TIKTOK_FIELDS_WE_READ, type InviteInfo } from "@/lib/contracts";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";

async function findInvite(inviteToken: string) {
  const invite = await db.campaignInfluencer.findUnique({
    where: { inviteToken },
    include: { campaign: { include: { song: true, owner: true } } },
  });
  if (!invite) throw new NotFoundError("Invite not found");
  return invite;
}

/** Public: the influencer opens the link before any login, so the token itself is the only key. */
export async function getInviteInfo(inviteToken: string): Promise<InviteInfo> {
  const invite = await findInvite(inviteToken);
  return {
    campaignTitle: invite.campaign.title,
    songTitle: invite.campaign.song.title,
    artist: invite.campaign.song.artist,
    labelName: invite.campaign.owner.labelName,
    status: invite.status,
    dataWeRead: [...TIKTOK_FIELDS_WE_READ],
  };
}

export interface TikTokIdentity {
  openId: string;
  /** Stored only because the consent screen asked for it (MVP-12). */
  displayName?: string;
}

/**
 * Called by the TikTok login callback (Job 4) after the code exchange.
 * A plain function, not an HTTP route, so nobody can mark an invite as joined without going through TikTok.
 * Calling it twice is safe: the first joinedAt is kept.
 */
export async function markInviteJoined(inviteToken: string, identity: TikTokIdentity): Promise<InviteInfo> {
  const invite = await findInvite(inviteToken);
  const owner = await db.influencer.findUnique({ where: { tiktokOpenId: identity.openId } });
  if (owner && owner.id !== invite.influencerId) {
    throw new ConflictError("This TikTok account is already linked to another influencer email");
  }
  await db.$transaction([
    db.influencer.update({
      where: { id: invite.influencerId },
      data: { tiktokOpenId: identity.openId, ...(identity.displayName ? { displayName: identity.displayName } : {}) },
    }),
    db.campaignInfluencer.update({
      where: { inviteToken },
      data: { status: "joined", joinedAt: invite.joinedAt ?? new Date() },
    }),
  ]);
  return getInviteInfo(inviteToken);
}
