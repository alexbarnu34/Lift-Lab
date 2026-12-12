import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/contracts";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";

const SESSION_COOKIE = "liftlab_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export class InvalidCredentialsError extends Error {
  constructor() {
    super("Invalid email or password");
  }
}

export class NotLoggedInError extends Error {
  constructor() {
    super("Not logged in");
  }
}

// HACKATHON SHORTCUT: stateless cookie "<userId>.<expiry>.<hmac>" instead of a session table. Proper fix: server-side sessions with revocation.
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("hex");
}

function encodeSession(userId: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${userId}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

function decodeSession(cookieValue: string): string | null {
  const [userId, expiresAt, signature] = cookieValue.split(".");
  if (!userId || !expiresAt || !signature) return null;
  const expected = Buffer.from(sign(`${userId}.${expiresAt}`), "hex");
  const actual = Buffer.from(signature, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  if (Number(expiresAt) < Date.now() / 1000) return null;
  return userId;
}

export async function logIn(email: string, password: string): Promise<SessionUser> {
  const user = await db.labelUser.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !verifyPassword(password, user.passwordHash)) throw new InvalidCredentialsError();
  const store = await cookies();
  store.set(SESSION_COOKIE, encodeSession(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return { id: user.id, email: user.email, labelName: user.labelName };
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/** The logged-in label user, or null when there is no valid session (not an error: e.g. the showcase page). */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const cookieValue = store.get(SESSION_COOKIE)?.value;
  const userId = cookieValue ? decodeSession(cookieValue) : null;
  if (!userId) return null;
  const user = await db.labelUser.findUnique({ where: { id: userId } });
  return user ? { id: user.id, email: user.email, labelName: user.labelName } : null;
}

export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new NotLoggedInError();
  return user;
}
