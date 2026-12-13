import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { DAY } from "../lib/ml/measurement";

test("analyst evidence: streams before and during, controls, what-if re-run and stored box 3 text", { timeout: 60_000 }, async () => {
  const pg = await PGlite.create();
  const server = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await server.start();
  // PGlite has one backend. Never inherit a developer's Neon connection in this process.
  const connectionString = "postgres://postgres:postgres@" + server.getServerConn() + "/postgres?sslmode=disable";
  process.env.DATABASE_URL = connectionString;
  delete process.env.LLM_API_KEY;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
  const globals = globalThis as typeof globalThis & { prisma?: PrismaClient };
  globals.prisma = db;
  try {
    for (const dir of readdirSync("prisma/migrations").filter(d => /^\d/.test(d)).sort()) {
      await pg.exec(readFileSync("prisma/migrations/" + dir + "/migration.sql", "utf8"));
    }
    const { createCampaign, TARGET_METRICS } = await import("../lib/campaigns");
    const { CampaignEvidence } = await import("../lib/ai/campaignEvidence");
    const { runAnalystTool } = await import("../lib/ai/analystTools");
    const { assessVerdict, assessmentThreadTitle } = await import("../lib/ai/verdictAssessment");
    const { getLatestVerdict } = await import("../lib/verdicts");
    const { InvalidRequestError, NotFoundError } = await import("../lib/errors");

    const owner = await db.labelUser.create({ data: { email: "fixture@example.test", labelName: "Test", passwordHash: "fixture" } });
    const date = (n: number) => new Date(Date.parse("2025-01-01") + n * DAY);
    for (const id of ["song", "a", "b", "c", "d"]) {
      await db.song.create({ data: { id, title: id, artist: id, spotifyId: id } });
      await db.songCountryDaily.createMany({ data: Array.from({ length: 21 }, (_, i) => ({
        songId: id, date: date(i - 14), countryCode: "RO", source: "spotify_charts" as const,
        spotifyStreams: id === "song" && i >= 14 ? 12000 : 10000,
      })) });
    }
    const noMail = { send: async () => new Set<string>() };
    const { campaignId } = await createCampaign(owner, {
      title: "Test", songId: "song", artist: "song", songTitle: "song", start: "2025-01-01", durationDays: 7,
      targets: TARGET_METRICS.map(metric => ({ metric, goal: 500 })), influencerEmails: [],
    }, "http://localhost", noMail);

    await assert.rejects(CampaignEvidence.open("someone-else", campaignId, new Date()), NotFoundError);
    const evidence = await CampaignEvidence.open(owner.id, campaignId, new Date());

    const before = await evidence.dailyStreams("RO", "before");
    assert.equal(before.days.length, 14);
    assert.ok(before.days.every(d => d.streams === 10000 && d.expectedWithoutCampaign === 10000 && d.extraStreams === null));
    const during = await evidence.dailyStreams("RO", "during");
    assert.deepEqual(during.days.map(d => d.extraStreams), Array(7).fill(2000));
    await assert.rejects(evidence.dailyStreams("DE", "all"), InvalidRequestError);

    const periods = await runAnalystTool(evidence, "compare_periods", {
      country: "ro", firstFrom: "2024-12-18", firstTo: "2024-12-31", secondFrom: "2025-01-01", secondTo: "2025-01-07",
    }) as Awaited<ReturnType<typeof evidence.comparePeriods>>;
    assert.equal(periods.first.averageStreams, 10000);
    assert.equal(periods.second.averageStreams, 12000);
    assert.equal(periods.second.averageExtraStreams, 2000);
    assert.equal(periods.averageStreamsChangePercent, 20);

    const controls = await evidence.controlSongs();
    assert.deepEqual(controls.controls.map(c => c.songId), ["a", "b", "c", "d"]);
    assert.ok(controls.controls.every(c => c.changePercent === 0 && c.chartDaysBefore === 14 && c.chartDaysDuring === 7));
    assert.equal(controls.campaignSong.changePercent, 20);
    assert.ok(controls.controls.every(c => c.source === "spotify_charts"));

    const whatIf = await evidence.liftWithoutControl("a");
    assert.equal(whatIf.original.extraStreamsPerDay, 2000);
    assert.equal(whatIf.original.controlSongs.length, 4);
    assert.equal(whatIf.withoutIt.extraStreamsPerDay, 2000);
    assert.deepEqual(whatIf.withoutIt.controlSongs, ["b (b)", "c (c)", "d (d)"]);

    // A verdict needs social evidence: one post with big reach.
    const person = await db.influencer.create({ data: { email: "person@example.test" } });
    const video = await db.video.create({ data: {
      campaignId, tiktokVideoId: "v", influencerId: person.id, postedAt: date(0), shareUrl: "", description: "", linkedBy: "manual", source: "tiktok",
    } });
    await db.videoSnapshot.create({ data: { videoId: video.id, capturedAt: date(6), views: 200000, likes: 0, comments: 0, shares: 0, source: "tiktok" } });
    const posting = await evidence.postingDays();
    assert.deepEqual(posting.postingDays, [
      { date: "2025-01-01", posts: 1, viewsSoFar: 200000, postsWithoutViews: 0, source: "tiktok" },
    ]);
    // The same total the verdict uses for box 1.
    assert.equal(posting.totalViewsOnCampaignPosts, 200000);
    assert.match((await getLatestVerdict(owner.id, campaignId, "final")).socialSize, /^200,000 /);

    // No LLM key: box 3 keeps the rule's sentence. A stored analyst read is reused, not rewritten.
    const empty = await assessVerdict(owner.id, campaignId, "final", new Date());
    assert.equal(empty.text, null);
    const verdict = await getLatestVerdict(owner.id, campaignId, "final");
    await db.chatThread.create({ data: { campaignId, title: assessmentThreadTitle(verdict), messages: { create: [
      { role: "user", content: "question" }, { role: "assistant", content: "Stored analyst read." },
    ] } } });
    const stored = await assessVerdict(owner.id, campaignId, "final", new Date());
    assert.equal(stored.text, "Stored analyst read.");
  } finally {
    await db.$disconnect();
    delete globals.prisma;
    await server.stop();
    await pg.close();
  }
});
