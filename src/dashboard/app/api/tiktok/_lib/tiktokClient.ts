/**
 * Owner: Job 4. TikTok Login Kit (web) + Display API, as documented on developers.tiktok.com:
 * - authorize:   https://developers.tiktok.com/docs/en/login-kit-web
 * - token:       https://developers.tiktok.com/docs/en/oauth-user-access-token-management
 * - video list:  https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list
 * We read only the fields listed on the consent screen (TIKTOK_FIELDS_WE_READ); no profile, no media files.
 */

const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const VIDEO_LIST_URL = "https://open.tiktokapis.com/v2/video/list/";

// user.info.basic is TikTok's baseline scope; video.list needs it alongside.
export const TIKTOK_SCOPES = ["user.info.basic", "video.list"] as const;
const VIDEO_FIELDS = [
  "id",
  "create_time",
  "share_url",
  "video_description",
  "title",
  "view_count",
  "like_count",
  "comment_count",
  "share_count",
] as const;
const MAX_COUNT_PER_PAGE = 20; // documented maximum

export class TikTokConfigError extends Error {}

export class TikTokApiError extends Error {
  constructor(step: string, detail: string) {
    super(`TikTok ${step} failed: ${detail}`);
    this.name = "TikTokApiError";
  }
}

export interface TikTokConfig {
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
}

export interface TikTokToken {
  openId: string;
  accessToken: string;
  grantedScopes: string[];
}

export interface TikTokVideo {
  id: string;
  createTime: Date;
  shareUrl: string;
  description: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
}

/** null when the TikTok keys are not set: the routes then run the offline walking-skeleton flow. */
export function readTikTokConfig(): TikTokConfig | null {
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  const redirectUri = process.env.TIKTOK_REDIRECT_URI;
  if (!clientKey && !clientSecret) return null;
  if (!clientKey || !clientSecret || !redirectUri) {
    throw new TikTokConfigError("Set TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET and TIKTOK_REDIRECT_URI together");
  }
  return { clientKey, clientSecret, redirectUri };
}

export function buildAuthorizeUrl(config: TikTokConfig, state: string): string {
  const params = new URLSearchParams({
    client_key: config.clientKey,
    response_type: "code",
    scope: TIKTOK_SCOPES.join(","),
    redirect_uri: config.redirectUri,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

/** `code` must already be URL-decoded (URLSearchParams.get does that). */
export async function exchangeCode(config: TikTokConfig, code: string): Promise<TikTokToken> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams({
      client_key: config.clientKey,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    }),
  });
  const body = (await response.json()) as {
    open_id?: string;
    access_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
    log_id?: string;
  };
  if (!response.ok || body.error || !body.open_id || !body.access_token) {
    throw new TikTokApiError("token exchange", `${body.error ?? response.status} ${body.error_description ?? ""} (log_id ${body.log_id ?? "-"})`);
  }
  return { openId: body.open_id, accessToken: body.access_token, grantedScopes: (body.scope ?? "").split(",") };
}

interface RawVideo {
  id: string;
  create_time: number;
  share_url?: string;
  video_description?: string;
  title?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  share_count?: number;
}

/**
 * The user's public videos posted on or after `since`, newest first.
 * The list is sorted by create_time descending, so paging stops at the first older video.
 */
export async function listVideosSince(accessToken: string, since: Date, maxPages = 5): Promise<TikTokVideo[]> {
  const videos: TikTokVideo[] = [];
  let cursor: number | undefined;
  for (let page = 0; page < maxPages; page++) {
    const response = await fetch(`${VIDEO_LIST_URL}?fields=${VIDEO_FIELDS.join(",")}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(cursor === undefined ? { max_count: MAX_COUNT_PER_PAGE } : { max_count: MAX_COUNT_PER_PAGE, cursor }),
    });
    const body = (await response.json()) as {
      data?: { videos?: RawVideo[]; cursor?: number; has_more?: boolean };
      error?: { code?: string; message?: string; log_id?: string };
    };
    if (!response.ok || (body.error?.code && body.error.code !== "ok")) {
      throw new TikTokApiError("video list", `${body.error?.code ?? response.status} ${body.error?.message ?? ""} (log_id ${body.error?.log_id ?? "-"})`);
    }
    const pageVideos = (body.data?.videos ?? []).map(toTikTokVideo);
    for (const video of pageVideos) {
      if (video.createTime < since) return videos;
      videos.push(video);
    }
    if (!body.data?.has_more || body.data.cursor === undefined) return videos;
    cursor = body.data.cursor;
  }
  return videos;
}

function toTikTokVideo(raw: RawVideo): TikTokVideo {
  return {
    id: raw.id,
    createTime: new Date(raw.create_time * 1000),
    shareUrl: raw.share_url ?? "",
    // Some posts only have a title; either can carry the campaign hashtag.
    description: [raw.video_description, raw.title].filter(Boolean).join(" ").trim(),
    views: raw.view_count ?? 0,
    likes: raw.like_count ?? 0,
    comments: raw.comment_count ?? 0,
    shares: raw.share_count ?? 0,
  };
}
