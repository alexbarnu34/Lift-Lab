import { NextResponse } from "next/server";
import type { LoginRequest, SessionUser } from "@/lib/contracts";
import { startSession } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json()) as LoginRequest;
  // TODO(Job2): read from db: find LabelUser by email and verify passwordHash.
  if (!body.email || !body.password) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
  const user: SessionUser = { id: "demo-user", email: body.email, labelName: "Demo Label" };
  await startSession(user.id);
  return NextResponse.json(user);
}
