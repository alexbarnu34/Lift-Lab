import { NextResponse } from "next/server";
import type { InviteInfo } from "@/lib/contracts";
import { toErrorResponse } from "@/lib/errors";
import { getInviteInfo } from "@/lib/invites";

// No session check: the influencer has no Lift Lab account; the unguessable token is the key.
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    return NextResponse.json<InviteInfo>(await getInviteInfo(token));
  } catch (error) {
    return toErrorResponse(error);
  }
}
