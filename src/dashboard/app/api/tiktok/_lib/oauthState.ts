import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * CSRF protection for the TikTok login: an unguessable `state` is sent to TikTok and kept in an httpOnly
 * cookie with the invite token, then compared when TikTok redirects back (Login Kit web docs).
 */

const COOKIE = "liftlab_tiktok_oauth";
const MAX_AGE_SECONDS = 10 * 60;

export class OAuthStateError extends Error {
  constructor(reason: string) {
    super(`TikTok login could not be verified: ${reason}`);
    this.name = "OAuthStateError";
  }
}

export interface PendingLogin {
  state: string;
  inviteToken: string;
}

export async function startPendingLogin(inviteToken: string): Promise<PendingLogin> {
  const pending = { state: randomBytes(24).toString("base64url"), inviteToken };
  const store = await cookies();
  store.set(COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // the cookie must travel on TikTok's top-level redirect back to us
    path: "/api/tiktok",
    maxAge: MAX_AGE_SECONDS,
  });
  return pending;
}

/** Reads and deletes the pending login; throws when the returned state does not match. */
export async function finishPendingLogin(returnedState: string | null): Promise<PendingLogin> {
  const store = await cookies();
  const raw = store.get(COOKIE)?.value;
  store.delete({ name: COOKIE, path: "/api/tiktok" });
  if (!raw) throw new OAuthStateError("the login took too long or cookies are blocked");
  const pending = JSON.parse(raw) as PendingLogin;
  if (!returnedState || !sameString(pending.state, returnedState)) throw new OAuthStateError("state mismatch");
  return pending;
}

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
