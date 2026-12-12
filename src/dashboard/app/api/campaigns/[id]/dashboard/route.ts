import { NextResponse } from "next/server";
import type { CampaignDashboard } from "@/lib/contracts";
import { simulated_dashboard } from "@/lib/mock/fixtures";

export async function GET(_request: Request, _context: { params: Promise<{ id: string }> }) {
  // TODO(Job2): read from db by campaign id; compute target status with calculateTargetStatus.
  return NextResponse.json<CampaignDashboard>(simulated_dashboard);
}
