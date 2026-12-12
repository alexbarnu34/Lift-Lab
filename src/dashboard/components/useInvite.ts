"use client";

import { useCallback, useEffect, useState } from "react";
import type { InviteInfo } from "@/lib/contracts";

export type InviteState =
  | { kind: "loading" }
  | { kind: "ready"; info: InviteInfo }
  | { kind: "unknown" }
  | { kind: "error" };

// lib/api.ts has no invite helper yet (Job 2), so the page reads the route directly.
async function fetchInvite(token: string): Promise<InviteState> {
  try {
    const response = await fetch(`/api/invite/${encodeURIComponent(token)}`, { cache: "no-store" });
    if (response.status === 404) return { kind: "unknown" };
    if (!response.ok) return { kind: "error" };
    return { kind: "ready", info: (await response.json()) as InviteInfo };
  } catch {
    return { kind: "error" };
  }
}

export function useInvite(token: string) {
  const [state, setState] = useState<InviteState>({ kind: "loading" });

  const load = useCallback(() => {
    setState({ kind: "loading" });
    fetchInvite(token).then(setState);
  }, [token]);

  useEffect(load, [load]);

  return { state, retry: load };
}

/** Plain words for each TikTok field the consent screen lists, and why we read it. */
export const TIKTOK_FIELD_TEXT: Record<string, { label: string; why: string }> = {
  video_description: { label: "Video description", why: "to find the campaign hashtag" },
  create_time: { label: "Date posted", why: "to place the video in the campaign" },
  view_count: { label: "Views", why: "campaign reach" },
  like_count: { label: "Likes", why: "campaign reach" },
  comment_count: { label: "Number of comments", why: "the count only, never the text" },
  share_count: { label: "Shares", why: "campaign reach" },
  share_url: { label: "Link to the video", why: "so the label can open it" },
};
