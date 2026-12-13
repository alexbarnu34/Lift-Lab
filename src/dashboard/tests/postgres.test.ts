import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { DAY } from "../lib/ml/measurement";

test("migrations, catalog, campaign creation, refreshed evidence and owner scoping", { timeout: 60_000 }, async () => {
  const pg = await PGlite.create();
  const server = new PGLiteSocketServer({ db: pg, host: "127.0.0.1", port: 0 });
  await server.start();
  const address = server.getServerConn();
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  // PGlite has one backend. Never inherit a developer's Neon connection in this process.
  const connectionString = "postgres://postgres:postgres@" + address + "/postgres?sslmode=disable";
  process.env.DATABASE_URL = connectionString;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }) });
  const globals = globalThis as typeof globalThis & { prisma?: PrismaClient };
  globals.prisma = db;
  try {
    for (const dir of readdirSync("prisma/migrations").filter(d => /^\d/.test(d)).sort()) {
      await pg.exec(readFileSync("prisma/migrations/" + dir + "/migration.sql", "utf8"));
    }
    const { createCampaign, searchCatalogSongs, TARGET_METRICS } = await import("../lib/campaigns");
    const { getCampaignGeoLift } = await import("../lib/geolift");
    const { getLatestVerdict } = await import("../lib/verdicts");
    const { getCampaignDashboard } = await import("../lib/dashboard");
    const owner = await db.labelUser.create({ data: { email: "fixture@example.test", labelName: "Test", passwordHash: "fixture" } });
    const date = (n: number) => new Date(Date.parse("2025-01-01") + n * DAY);
    for (const id of ["song", "a", "b", "c", "d"]) {
      await db.song.create({ data: { id, title: id, artist: id, spotifyId: id } });
      await db.songCountryDaily.createMany({ data: Array.from({ length: 21 }, (_, i) => ({
        songId: id, date: date(i - 14), countryCode: "RO", source: "spotify_charts" as const,
        spotifyStreams: id === "song" && i >= 14 ? 12000 : 10000,
      })) });
    }
    await db.songKeyword.createMany({ data: ["kworb", "youtube_autocomplete"].map(source => ({
      songId: "song", countryCode: "RO", source, keyword: source, rank: 1,
    })) });
    const [item] = await searchCatalogSongs("Song");
    assert.deepEqual(item.keywords, ["youtube_autocomplete"]);
    assert.equal(item.coverage[0].observedDays, 21);
    const noMail = { send: async () => new Set<string>() };
    const request = {
      title: "Test", songId: item.id, artist: "song", songTitle: "SONG", start: "2025-01-01", durationDays: 7,
      targets: TARGET_METRICS.map(metric => ({ metric, goal: 500 })), influencerEmails: [],
    };
    await assert.rejects(createCampaign(owner, { ...request, songId: "a" }, "http://localhost", noMail), /exact/);
    const created = await createCampaign(owner, request, "http://localhost", noMail);
    assert.equal(created.analysisStatus, "waiting_for_social");
    const id = created.campaignId;
    await assert.rejects(getCampaignGeoLift("other", id), /not found/i);
    await assert.rejects(getLatestVerdict(owner.id, id, "final"), /waiting_for_social/);
    const dashboard = await getCampaignDashboard(owner.id, id, date(10));
    assert.equal(dashboard.targets.find(t => t.metric === "extra_streams")?.current.value, 14000);
    assert.equal((await db.liftEstimate.findFirstOrThrow()).observedExtraTotal, 14000);
    const geo = await getCampaignGeoLift(owner.id, id);
    assert.equal(geo.countries[0].extraStreamsPerDay, 2000);
    assert.equal(geo.countries[0].source, "spotify_charts");
    assert.equal(geo.countries[0].tiktokViewsShare, null);
    const person = await db.influencer.create({ data: { email: "person@example.test" } });
    const video = await db.video.create({ data: {
      campaignId: id, tiktokVideoId: "test", influencerId: person.id, postedAt: date(0), shareUrl: "",
      description: "", linkedBy: "manual", source: "tiktok",
    } });
    for (const [day, views, expected] of [[4, 40000, "boost"], [6, 200000, "scale"]] as const) {
      await db.videoSnapshot.create({ data: {
        videoId: video.id, capturedAt: date(day), views, likes: 0, comments: 0, shares: 0, source: "tiktok",
      } });
      const verdict = await getLatestVerdict(owner.id, id, "final");
      assert.equal(verdict.situation, expected);
      assert.equal(verdict.conversion.extraStreamsPerDay, geo.countries[0].extraStreamsPerDay);
      assert.equal(verdict.conversion.source, "spotify_charts");
      assert.equal(await db.verdict.count(), 1);
    }
    await db.video.update({ where: { id: video.id }, data: { postedAt: date(3) } });
    await assert.rejects(getLatestVerdict(owner.id, id, "final"), /timing_unclear/);
    assert.equal(await db.verdict.count(), 0);
  } finally {
    await db.$disconnect();
    delete globals.prisma;
    await server.stop();
    await pg.close();
  }
});
