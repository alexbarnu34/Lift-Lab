import { NextResponse } from "next/server";
import type { CatalogSongItem } from "@/lib/contracts";
import { requireSessionUser } from "@/lib/auth";
import { searchCatalogSongs } from "@/lib/campaigns";
import { toErrorResponse } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const q = new URL(request.url).searchParams.get("q") ?? undefined;
    return NextResponse.json<CatalogSongItem[]>(await searchCatalogSongs(q));
  } catch (error) {
    return toErrorResponse(error);
  }
}
