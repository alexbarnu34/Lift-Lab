import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  buildAuthorizeUrl,
  exchangeCode,
  listVideosSince,
  TikTokApiError,
  type TikTokVideo,
} from "../app/api/tiktok/_lib/tiktokClient";
import { carriesHashtag, selectCampaignVideos } from "../app/api/tiktok/_lib/videoStats";

const config = { clientKey: "key123", clientSecret: "secret", redirectUri: "https://lift.example/api/tiktok/callback" };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(...bodies: unknown[]): RequestInit[] {
  const calls: RequestInit[] = [];
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    calls.push(init);
    return new Response(JSON.stringify(bodies[calls.length - 1]), { status: 200 });
  }) as typeof fetch;
  return calls;
}

test("authorize url asks for both scopes and carries the state", () => {
  const url = new URL(buildAuthorizeUrl(config, "st4te"));
  assert.equal(url.origin + url.pathname, "https://www.tiktok.com/v2/auth/authorize/");
  assert.equal(url.searchParams.get("client_key"), "key123");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("scope"), "user.info.basic,video.list");
  assert.equal(url.searchParams.get("redirect_uri"), config.redirectUri);
  assert.equal(url.searchParams.get("state"), "st4te");
});

test("token exchange returns the open id and granted scopes", async () => {
  const calls = stubFetch({ open_id: "open-1", access_token: "act.1", scope: "user.info.basic,video.list" });
  const token = await exchangeCode(config, "code-1");
  assert.deepEqual(token, { openId: "open-1", accessToken: "act.1", grantedScopes: ["user.info.basic", "video.list"] });
  const sent = new URLSearchParams(String(calls[0].body));
  assert.equal(sent.get("grant_type"), "authorization_code");
  assert.equal(sent.get("code"), "code-1");
  assert.equal(sent.get("redirect_uri"), config.redirectUri);
});

test("token exchange errors are raised, not swallowed", async () => {
  stubFetch({ error: "invalid_request", error_description: "Redirect_uri is not matched", log_id: "L1" });
  await assert.rejects(exchangeCode(config, "code-1"), TikTokApiError);
});

const raw = (id: string, isoDate: string, description: string) => ({
  id,
  create_time: Date.parse(isoDate) / 1000,
  share_url: `https://www.tiktok.com/v/${id}`,
  video_description: description,
  view_count: 100,
  like_count: 10,
  comment_count: 2,
  share_count: 1,
});

test("video list pages until the videos are older than the campaign start", async () => {
  const calls = stubFetch(
    { data: { videos: [raw("v3", "2026-12-12", "a"), raw("v2", "2026-12-11", "b")], cursor: 111, has_more: true }, error: { code: "ok" } },
    { data: { videos: [raw("v1", "2026-12-10", "c"), raw("v0", "2026-11-01", "old")], cursor: 222, has_more: true }, error: { code: "ok" } },
  );
  const videos = await listVideosSince("act.1", new Date("2026-12-01"));
  assert.deepEqual(videos.map((v) => v.id), ["v3", "v2", "v1"]);
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(String(calls[1].body)), { max_count: 20, cursor: 111 });
  assert.equal(videos[0].views, 100);
});

test("video list API errors are raised", async () => {
  stubFetch({ error: { code: "scope_not_authorized", message: "no", log_id: "L2" } });
  await assert.rejects(listVideosSince("act.1", new Date("2026-12-01")), TikTokApiError);
});

test("hashtag matching is whole-tag and case-insensitive", () => {
  assert.ok(carriesHashtag("new dance #LiftLabDemoA 🔥", "#liftlabdemoa"));
  assert.ok(carriesHashtag("#liftlabdemoa", "liftlabdemoa"));
  assert.ok(!carriesHashtag("#liftlabdemoab", "#liftlabdemoa"));
  assert.ok(!carriesHashtag("liftlabdemoa without the hash", "#liftlabdemoa"));
});

test("only the videos with the campaign hashtag are kept", () => {
  const video = (id: string, description: string): TikTokVideo => ({
    id, description, createTime: new Date(), shareUrl: "", views: 0, likes: 0, comments: 0, shares: 0,
  });
  const kept = selectCampaignVideos([video("a", "#liftlab_x go"), video("b", "other #trend")], "#liftlab_x");
  assert.deepEqual(kept.map((v) => v.id), ["a"]);
});
