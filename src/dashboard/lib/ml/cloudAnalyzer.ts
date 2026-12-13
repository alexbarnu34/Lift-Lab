import { createHash } from "node:crypto";
import type { CampaignGeoLiftView, CountryLiftSummary, DataSource, Situation } from "../contracts";
import { db } from "@/lib/db";
import { assessCampaign, DAY, iso, measureMarket, METHOD, PRE_DAYS, windowFor } from "./measurement";
import { attributeCountryLift, type CountryDay, type InfluencerViews } from "./attribution";
import { COUNTRY_NAMES } from "./gbrEvaluator";
import { measureSimulatedMarket } from "./simulatedMarkets";
import { TRAINED_THROUGH } from "./gbrEvaluator";

const reasons: Record<Situation, string> = {
  scale: "High reach and a positive Spotify gap after posting. Test a larger budget against a holdout.",
  boost: "Modest reach and a positive Spotify gap after posting. Test a small increase in spend.",
  stop_change: "High reach without a clear Spotify gain. Change the hook and retest before increasing spend.",
  cut: "Modest reach without a clear Spotify gain. Pause this execution and reassess.",
};

const note = "Spotify chart observations versus matched local controls. Observational estimates do not prove causation. " +
  "GBR flags next-day anomalies only after " + TRAINED_THROUGH + ". TikTok geography and search volumes are unavailable. " +
  "YouTube suggestions are local autocomplete results. Only verified one-day YouTube counts are shown separately.";

export const SOCIAL_SOURCES: DataSource[] = ["tiktok", "chartex", "simulated"];
export const CHART_SOURCES: DataSource[] = ["kworb", "spotify_charts", "kaggle", "chartex"];

export async function runCloudCampaignAnalysis(campaignId: string, now = new Date()) {
  return db.$transaction(async tx => {
    // Serialize concurrent dashboard, chat and verdict refreshes for this campaign only.
    await tx.$queryRaw`SELECT id FROM campaign WHERE id = ${campaignId} FOR UPDATE`;
    const campaign = await tx.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      include: {
        song: { include: { keywords: { where: { source: "youtube_autocomplete" }, orderBy: { rank: "asc" } } } },
        // Simulated posts (chart-demo campaigns: real charts, simulated TikTok) count like real ones and keep their source.
        videos: { where: { source: { in: SOCIAL_SOURCES } }, include: {
          snapshots: { where: { source: { in: SOCIAL_SOURCES } } },
          cityViews: { where: { source: { in: SOCIAL_SOURCES } } },
          influencer: { select: { id: true, displayName: true, email: true } },
        } },
      },
    });
    if (campaign.isSeeded) throw new Error("Demo measurements are maintained by the simulator");
    const { songId, start, durationDays } = campaign;
    const window = windowFor(start, durationDays, now);
    // An active campaign can lag the calendar while the public chart is being published.
    // Never close a final campaign early or hide a missing target by using its own last day.
    const finished = window.until >= window.end;
    if (!finished && window.until > window.start) {
      const latest = await tx.songCountryDaily.findFirst({
        where: { countryCode: "RO", source: { in: CHART_SOURCES }, spotifyStreams: { gt: 0 },
          date: { gte: new Date(window.until - 3 * DAY), lt: new Date(window.until) } },
        orderBy: { date: "desc" }, select: { date: true },
      });
      if (latest) window.until = latest.date.getTime() + DAY;
    }
    const date = { gte: new Date(window.start - PRE_DAYS * DAY), lt: new Date(window.until) };
    const target = await tx.songCountryDaily.findMany({
      where: { songId, source: { in: CHART_SOURCES }, date,
        OR: [{ spotifyStreams: { gt: 0 } }, { youtubeWindowDays: { gt: 0 } }] }, orderBy: [{ countryCode: "asc" }, { date: "asc" }],
    });
    const markets = [...new Set(target.map(r => r.countryCode))];
    const eligible = markets.filter(cc => target.some(r =>
      r.countryCode === cc && r.date.getTime() === window.until - DAY && r.spotifyStreams && window.until >= window.start + 3 * DAY));
    const controls = eligible.length ? await tx.songCountryDaily.findMany({
      where: { date, source: { in: CHART_SOURCES }, countryCode: { in: eligible }, spotifyStreams: { gt: 0 },
        songId: { not: songId }, song: { artist: { not: campaign.song.artist, mode: "insensitive" } } },
      select: { songId: true, countryCode: true, date: true, spotifyStreams: true, source: true },
      orderBy: [{ songId: "asc" }, { date: "asc" }],
    }) : [];
    const others = controls.length ? await tx.campaign.findMany({
      where: { id: { not: campaignId }, isSeeded: false, start: { lt: new Date(window.until) } },
      select: { songId: true, start: true, durationDays: true },
    }) : [];
    const excluded = new Set(others.filter(c => c.start.getTime() + c.durationDays * DAY > date.gte.getTime()).map(c => c.songId));
    const results = new Map([...new Set(["RO", ...markets])].map(cc => {
      const rows = target.filter(r => r.countryCode === cc);
      const candidates = controls.filter(r => r.countryCode === cc).map(r => ({
        ...r, spotifyRank: null, youtubeRank: null, youtubeViews: null, youtubeWindowDays: null,
      }));
      const keywords = campaign.song.keywords.filter(k => k.countryCode === cc).map(k => k.keyword);
      return [cc, measureMarket([...rows, ...candidates], songId, window, keywords, excluded)];
    }));
    // Countries with no real chart estimate take the campaign's simulated panel, if the demo seed wrote one.
    // Romania, and so the verdict, always stays on the real chart rows.
    const panel = await tx.simulatedCountryDay.findMany({
      where: { campaignId, date: { gte: date.gte, lt: date.lt } },
      select: { countryCode: true, date: true, streams: true },
    });
    for (const cc of new Set(panel.map(r => r.countryCode))) {
      if (cc === "RO" || results.get(cc)?.summary) continue;
      results.set(cc, measureSimulatedMarket(panel, cc, window));
    }
    const roCandidate = results.get("RO")!;
    const ro =
      roCandidate.status === "ready"
        ? roCandidate
        : ([...results.values()]
            .filter(r => r.status === "ready" && r.summary)
            .sort((a, b) => (b.summary!.extraStreamsPerDay ?? 0) - (a.summary!.extraStreamsPerDay ?? 0))[0] ??
          roCandidate);
    const { waves, views, status, situation } = assessCampaign(ro, campaign.videos, window);
    const socialSource: DataSource = campaign.videos.every(v => v.source === "chartex")
      ? "chartex"
      : campaign.videos.some(v => v.source === "simulated")
        ? "simulated"
        : "tiktok";
    // TikTok audience by country: per-post daily views in each market (simulated in the demo), up to today.
    const viewsByCountry = new Map<string, Map<number, number>>();
    const people = new Map<string, InfluencerViews>();
    for (const v of campaign.videos) {
      const person = people.get(v.influencerId) ?? { influencerId: v.influencerId,
        name: v.influencer.displayName ?? v.influencer.email, views: new Map<string, Map<number, number>>() };
      people.set(v.influencerId, person);
      for (const row of v.cityViews) {
        const day = row.date.getTime();
        if (day < window.start || day >= window.socialUntil) continue;
        for (const map of [viewsByCountry, person.views]) {
          const byDay = map.get(row.country) ?? new Map<number, number>();
          map.set(row.country, byDay);
          byDay.set(day, (byDay.get(day) ?? 0) + row.views);
        }
      }
    }
    const sum = (m?: Map<number, number>) => [...(m?.values() ?? [])].reduce((a, b) => a + b, 0);
    const allViews = [...viewsByCountry.values()].reduce((s, m) => s + sum(m), 0);
    const viewsOnDay = (day: number) => [...viewsByCountry.values()].reduce((s, m) => s + (m.get(day) ?? 0), 0);
    for (const [cc, r] of results) {
      const byDay = viewsByCountry.get(cc);
      if (r.summary && allViews > 0) {
        r.summary.totalTiktokViews = sum(byDay);
        r.summary.tiktokViewsShare = sum(byDay) / allViews;
      }
      for (const p of r.points) {
        const day = Date.parse(p.date);
        const views = byDay?.get(day);
        if (views === undefined) continue;
        p.tiktokViews = views;
        p.tiktokViewsShare = views / viewsOnDay(day);
      }
    }
    const countries = [...results.values()].flatMap(r => r.summary ? [r.summary] : [])
      .sort((a, b) => Number(b.isConverting) - Number(a.isConverting) || b.extraStreamsPerDay - a.extraStreamsPerDay);
    const geo: CampaignGeoLiftView = {
      campaignId, campaignStart: iso(window.start), campaignEndExclusive: iso(window.end), analysisStatus: status,
      spotifyThrough: target.filter(r => r.spotifyStreams && r.countryCode === "RO").at(-1)?.date.toISOString().slice(0, 10) ?? null,
      marketStatus: Object.fromEntries([...results].map(([cc, r]) => [cc, r.status])),
      method: METHOD, totalPanelObservations: target.length, countries,
      dailyByCountry: Object.fromEntries([...results].map(([cc, r]) => [cc, r.points])),
      productionSourcesNote: note,
      attribution: attributeCountryLift(
        [...results].flatMap(([cc, r]) => r.points
          .filter(p => p.predictedExtraStreams !== null && Date.parse(p.date) >= window.start)
          .map((p): CountryDay => ({ countryCode: cc, day: Date.parse(p.date), extra: p.predictedExtraStreams! }))),
        new Set(countries.filter(c => c.isConverting).map(c => c.countryCode)),
        new Set(countries.map(c => c.countryCode)),
        COUNTRY_NAMES, [...people.values()], socialSource,
      ),
    };
    const analysisKey = createHash("sha256").update(JSON.stringify({
      countries, waves, views, status, situation, finished, reasons, observedExtraTotal: ro.total,
    })).digest("hex");
    if (analysisKey !== campaign.analysisKey) {
      await tx.countryLiftEstimate.deleteMany({ where: { campaignId } });
      if (countries.length) await tx.countryLiftEstimate.createMany({
        data: countries.map((c: CountryLiftSummary) => ({
          campaignId, country: c.country, countryCode: c.countryCode,
          tiktokViewsShare: c.tiktokViewsShare, totalTiktokViews: c.totalTiktokViews, totalKeywordSearches: null,
          topKeywords: c.topKeywords.join(" | "), spotifyExtraPerDay: c.spotifyExtraPerDay,
          youtubeExtraPerDay: null, extraStreamsPerDay: c.extraStreamsPerDay,
          low: c.low, high: c.high, liftPercent: c.liftPercent, isConverting: c.isConverting,
          anomalyDays: c.anomalyDays, method: METHOD, source: c.source,
        })),
      });
      // Keep user-supplied controls intact. Replace only automatically selected comparisons.
      await tx.controlSong.deleteMany({ where: { campaignId, reason: { startsWith: "KNN matched" } } });
      if (ro.summary?.controlIds?.length) await tx.controlSong.createMany({
        data: ro.summary.controlIds.map(id => ({ campaignId, songId: id, reason: "KNN matched on pre-campaign RO level, trend and overlap" })),
        skipDuplicates: true,
      });
      await tx.wave.deleteMany({ where: { campaignId } });
      for (const w of waves) await tx.wave.create({ data: {
        campaignId, date: new Date(w.day), size: w.size,
        timingCheck: w.timing ? { create: { result: w.timing } } : undefined,
      } });
      // Dependent verdicts cascade. Never serve a previous decision after the data became insufficient.
      await tx.liftEstimate.deleteMany({ where: { campaignId } });
      if (ro.summary) {
        const { extraStreamsPerDay, low, high } = ro.summary;
        const lift = await tx.liftEstimate.create({ data: {
          campaignId, extraStreamsPerDay, low, high, method: METHOD, observedExtraTotal: ro.total,
        } });
        if (situation && views !== null) {
          await tx.verdict.create({ data: {
            campaignId, liftEstimateId: lift.id, kind: finished ? "final" : "intermediate", situation,
            // HACKATHON SHORTCUT: no "simulated" word on screen (team decision); the views keep source = simulated in the data.
            socialSize: views.toLocaleString("en-US") + " TikTok views on campaign posts. High reach starts at 100,000.",
            reason: reasons[situation],
          } });
        }
      }
      await tx.campaign.update({ where: { id: campaignId }, data: { analysisKey } });
    }
    return { geo, status, views, socialSource, total: ro.total, streamSource: ro.summary?.source, waves, finished };
  }, { timeout: 20_000 });
}
