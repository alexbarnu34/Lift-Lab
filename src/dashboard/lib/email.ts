import nodemailer from "nodemailer";

export interface InviteEmail {
  to: string;
  inviteUrl: string;
  campaignTitle: string;
  songTitle: string;
  artist: string;
  labelName: string;
}

/** Sends the invite links. The campaign never depends on it: the links are always shown on screen too. */
export interface InviteMailer {
  /** Returns the addresses the email was handed to; a failed address is left out, never thrown. */
  send(invites: InviteEmail[]): Promise<Set<string>>;
}

function renderText(invite: InviteEmail): string {
  return [
    `Hi,`,
    ``,
    `${invite.labelName} invites you to the TikTok campaign "${invite.campaignTitle}" for "${invite.songTitle}" by ${invite.artist}.`,
    ``,
    `Join here: ${invite.inviteUrl}`,
    ``,
    `You log in with TikTok and we show you exactly which fields we read before you agree.`,
    ``,
    `Lift Lab`,
  ].join("\n");
}

/** Gmail SMTP with an App Password (needs 2-Step Verification on the account). Gmail allows about 500 emails a day. */
class GmailInviteMailer implements InviteMailer {
  private readonly transport;

  constructor(
    private readonly user: string,
    appPassword: string,
  ) {
    this.transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass: appPassword } });
  }

  async send(invites: InviteEmail[]): Promise<Set<string>> {
    const results = await Promise.allSettled(
      invites.map((invite) =>
        this.transport.sendMail({
          from: `"Lift Lab" <${this.user}>`,
          to: invite.to,
          subject: `${invite.labelName} invites you to "${invite.campaignTitle}"`,
          text: renderText(invite),
        }),
      ),
    );
    const sent = new Set<string>();
    results.forEach((result, index) => {
      if (result.status === "fulfilled") sent.add(invites[index].to);
      else console.error(`Invite email to ${invites[index].to} failed:`, result.reason);
    });
    return sent;
  }
}

/** Used when no Gmail credentials are set (local dev, tests, a demo without Wi-Fi): nothing is sent. */
class DisabledInviteMailer implements InviteMailer {
  async send(): Promise<Set<string>> {
    return new Set();
  }
}

export function createInviteMailer(): InviteMailer {
  const user = process.env.GMAIL_USER?.trim();
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (user && appPassword) return new GmailInviteMailer(user, appPassword);
  // Logged so a missing setting shows up in the terminal or the Vercel function logs instead of failing silently.
  const missing = [user ? null : "GMAIL_USER", appPassword ? null : "GMAIL_APP_PASSWORD"].filter(Boolean).join(" and ");
  console.warn(`Invite emails are off: ${missing} not set. The invite links are only shown on screen.`);
  return new DisabledInviteMailer();
}
