import { NextResponse } from "next/server";
import type { VerdictKind, VerdictView } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { InvalidRequestError, toErrorResponse } from "@/lib/errors";
import { getLatestVerdict } from "@/lib/verdicts";

function parseKind(request: Request): VerdictKind {
  const kind = new URL(request.url).searchParams.get("kind") ?? "intermediate";
  if (kind !== "intermediate" && kind !== "final") throw new InvalidRequestError("kind must be intermediate or final");
  return kind;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser();
    const { id } = await context.params;
    return NextResponse.json<VerdictView>(await getLatestVerdict(user.id, id, parseKind(request)));
  } catch (error) {
    return toErrorResponse(error);
  }
}
