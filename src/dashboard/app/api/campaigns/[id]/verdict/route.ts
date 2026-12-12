import { NextResponse } from "next/server";
import type { VerdictKind, VerdictView } from "@/lib/contracts";
import { simulated_verdict } from "@/lib/mock/fixtures";

export async function GET(request: Request, _context: { params: Promise<{ id: string }> }) {
  const kind: VerdictKind = new URL(request.url).searchParams.get("kind") === "final" ? "final" : "intermediate";
  // TODO(Job2): read from db: the stored Verdict + LiftEstimate of this kind (written by the Python analysis).
  return NextResponse.json<VerdictView>({ ...simulated_verdict, kind });
}
