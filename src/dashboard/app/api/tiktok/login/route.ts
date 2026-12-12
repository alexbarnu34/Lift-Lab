import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  // TODO(Job4): Login Kit OAuth (sandbox), scope video.list: redirect to TikTok's authorize URL with state = token.
  return NextResponse.redirect(new URL(`/api/tiktok/callback?state=${encodeURIComponent(token)}&code=placeholder`, request.url));
}
