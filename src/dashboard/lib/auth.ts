import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/contracts";
import { db } from "@/lib/db";

const SESSION_COOKIE = "liftlab_session";

// HACKATHON SHORTCUT: plain httpOnly cookie holding the LabelUser id. Proper fix: signed/encrypted session.
// TODO(Job2): harden (sign the cookie, expiry, password hash check on login).
export async function startSession(userId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, userId, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const userId = store.get(SESSION_COOKIE)?.value;
  if (!userId) return null;
  // TODO(Job2): read from db: const user = await db.labelUser.findUnique(...)
  void db;
  return { id: userId, email: "demo@label.example", labelName: "Demo Label" };
}

export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Not logged in");
  return user;
}
