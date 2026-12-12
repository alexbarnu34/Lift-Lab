import { NextResponse } from "next/server";
import type { LoginRequest } from "@/lib/contracts";
import { InvalidCredentialsError, logIn } from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json()) as Partial<LoginRequest>;
  if (!body.email || !body.password) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
  try {
    return NextResponse.json(await logIn(body.email, body.password));
  } catch (error) {
    if (error instanceof InvalidCredentialsError) return NextResponse.json({ error: error.message }, { status: 401 });
    throw error;
  }
}
