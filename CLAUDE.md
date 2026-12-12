# Lift Lab: notes for AI coding agents

Put this file at the root of the Lift Lab repo and keep it current. Agents read it before every task.
Scope source of truth: `doc/` (decision log MVP-01 to MVP-15, requirements, user stories, definition of done, system design).

## What we're building
Lift Lab tells a label marketer how much of the money spent on a TikTok campaign turned into real streams, and where to put the next euro. Romania only. Scope = the team's label + influencer table (MVP-13):

**Label view**
1. Showcase page (static), then label login (one seeded demo account).
2. CRM: sidebar with campaigns + log out; the selected campaign's dashboard is the main view.
3. Create campaign: title, song, artist, start date + duration, 4 targets with goals, influencer emails → invite links.
4. Dashboard: influencers joined / pending, each with a dropdown of their TikToks filtered by the campaign hashtag; 4 target cards with status (not started | in progress | completed, calculated, not stored); time bar of the campaign; button for an intermediate verdict.
5. Verdict: 3 boxes (social size, conversion = lift with range, recommendation = one of 4 situations: boost, stop or change, scale, cut early). Shown automatically when the campaign ends.
6. AI chatbot panel (opened/closed by a button): answers from the campaign's stored data; "reply" on a verdict box quotes it. Chat history under campaigns (cut first if time runs short).

**Influencer view:** invite link → "Login with TikTok" (sandbox, scope `video.list`) → consent screen listing the fields we read → confirmation.

**Measurement (unchanged):** campaign song vs 3–5 control songs, difference-in-differences on log daily streams + bootstrap range; per-video anomalies grouped into song-level waves; timing check per wave (3 days after vs 3 before).

**City Geo-Lift ML (MVP-16, additive daily panel):** alongside the national campaign lift, a two-stage `scikit-learn` Gradient Boosting model (`analysis/geolift.py`, method `gbr_double_ml_city_panel`) runs on a daily `City × Day` panel (daily TikTok city view shares & counts paired with daily city Spotify streams across Romanian cities and EU diaspora hubs). It predicts daily counterfactual city streams, detects local daily city anomalies, and ranks cities by daily conversion (`extraStreamsPerDay`, 95% bootstrap `[low, high]`, `liftPercent`, `isConverting`). Demo data is simulated (`source = simulated`); in production, daily city streams come from Spotify for Artists / distributor trend feeds and city shares from TikTok Location Analytics.

**Influencer attribution across cities (MVP-17, additive):** per-video daily city views (`VideoCityDailyView`, through the new `VideoCityViewsSource` port) are summed per influencer. `analysis/attribution.py` (method `lagged_view_share_city_day`) credits every City x Day's extra streams (real streams minus the Geo-Lift counterfactual) to the influencers in proportion to their views in that city over the 2 days before; a city that did not rise credits nobody (Timisoara: mostly Ana, rose; Constanta: mostly Bogdan, flat). Assumption: within one city and day, a view converts the same whoever posted it. Output per influencer: share of the city lift (0..1) with a range from a bootstrap over campaign days, `leadProbability` (the UI names a leader from 0.8, `lib/geolift.ts`), `confidence` (share of resamples giving them the same role: led / helped 10%+ / little; High from 0.8, Medium from 0.5), `cityLiftExplained` (R^2 of city-day lift on lagged views) and share of their views in converting cities. Conversion level (very high / high / medium / low / very low) comes from the share of the lift, one level lower when views were mostly wasted (`lib/domain/conversion.ts`). A share with a range, never a stream count per clip or per person. Only a simulated adapter exists (HACKATHON SHORTCUT): no confirmed official TikTok source of per-video audience cities yet. Demo: 5 simulated creators, each owning one telling city.

**Demo data (MVP-14):** the demo reads a database seeded with **simulated data** generated through the ports (known planted lift, fixed random seed, `source = simulated`, labelled in the UI). Real fetchers are built behind the same ports; one real call live is optional.

Out of the MVP: AI generation, creator library page, per-creator playlists, payments, other markets, live releases screen, posting clips for creators.

Hackathon: Hackstage, 12–13 Dec 2026.

## Stack and commands
- Front end and API routes: Next.js (TypeScript) in `src/dashboard`, hosted on Vercel  ·  Analysis: Python scripts (pandas, statsmodels) in `src/backend`  ·  Database: PostgreSQL on Neon via Prisma (MVP-15); one Neon branch per developer, `main` for the demo
- Connection strings (see .env.example): DATABASE_URL = Neon pooled URL (app runtime on Vercel); DIRECT_URL = Neon direct URL (Prisma CLI migrations and the Python scripts). Both go in src/dashboard/.env and src/backend/.env; Vercel needs DATABASE_URL, DIRECT_URL, SESSION_SECRET, TIKTOK_*, LLM_API_KEY, APP_BASE_URL.
- Node version: 22  ·  Python version: 3.11+
- Install: `cd src/dashboard && npm install` and `cd src/backend && pip install -e ".[dev]"`
- Run the app: `cd src/dashboard && npm run dev`
- Migrate the database: `cd src/dashboard && npm run db:migrate -- --name <change>` (Job 2 only)
- Import and analyse: `cd src/backend && python -m lift_lab.jobs.run_analysis --campaign-id <id>`
- Tests: `cd src/dashboard && npm test` and `cd src/backend && python -m pytest -q` (includes `tests/test_lift_recovery.py`)
- Seed demo data: `cd src/backend && python -m lift_lab.jobs.seed_demo` (add `--dry-run` to try it without a database; deterministic, simulated, MVP-14)
- Deploy: Vercel project with Root Directory = src/dashboard; `npm install` runs `prisma generate` (postinstall). Migrations are NOT run in the Vercel build: Job 2 runs `npm run db:deploy` against Neon main after merging a migration.

## Architecture
```
src/dashboard/app/(pages)/   Job 1: showcase, login, campaigns, campaigns/new, invite/[token]
src/dashboard/components/    Job 1: sidebar, target cards, time bar, verdict boxes, chat panel UI
src/dashboard/app/api/       Job 2: auth, campaigns, invites, dashboard, verdict
src/dashboard/app/api/tiktok Job 4: TikTok Login Kit callback, video import
src/dashboard/app/api/chat   Job 4: chatbot endpoint
src/dashboard/lib/           Job 2: contracts.ts (API types), decision rules, target status, Prisma client
src/dashboard/lib/ai/        Job 4: CampaignExplainer (LLM + fake)
src/dashboard/prisma/        Job 2 ONLY: schema.prisma + migrations/ (the ONLY place the schema changes)
src/backend/lift_lab/ports/           StreamSource, SoundUsageSource, VideoStatsSource (abstract classes)
src/backend/lift_lab/adapters/        simulated (demo seed), chart source, chartex, tiktok display
src/backend/lift_lab/analysis/        anomalies.py (videos -> waves), lift.py, timing.py, verdict.py, series.py
src/backend/lift_lab/db/              writer.py (plain SQL INSERTs into the Prisma tables; never creates or alters tables)
src/backend/lift_lab/jobs/            seed_demo.py, run_analysis.py, export_summary.py, demo_dataset.py (entry points: the only place adapters are chosen)
src/backend/lift_lab/tests/  (see src/backend/tests/)
src/backend/lift_lab/analysis/geolift.py      City x Day Gradient Boosting Double-ML counterfactual & daily city lift
src/dashboard/lib/geolift.ts                  Job 2: loads stored CityLiftEstimate + CityDailyMetric rows
src/dashboard/app/api/campaigns/[id]/geolift  Job 2: GET endpoint returning daily & summary Geo-Lift ML view
src/backend/lift_lab/analysis/attribution.py  City x Day influencer attribution (lagged-view credit + day bootstrap)
src/dashboard/components/AttributionPanel.tsx Job 1: "Who drove the city lift" block in the Geo-Lift section
src/backend/tests/           test_lift_recovery.py
```
Work split and owners: https://claude.ai/artifact/4rnZDfCSa25AnaXwmsWFkR
- **SRP** (one actor per module): import, lift analysis, decision rules and UI are separate.
- **DIP:** analysis depends on `src/backend/lift_lab/ports/`, never on adapters.
- **Code first:** Prisma owns the schema. Python writes rows into Prisma's tables but never creates or alters tables.

## Data model (Prisma; change only with team agreement, and update this file)
- **LabelUser:** id, email, passwordHash, labelName  (1 → n Campaign)
- **Song:** id, title, artist, spotifyId?, chartexSoundId?
- **Campaign:** id, ownerId, songId, title, hashtag (unique), start, durationDays, isSeeded
- **CampaignTarget:** campaignId, metric (influencers_joined | campaign_views | sound_creates | extra_streams), goal. Status is calculated.
- **Influencer:** id, tiktokOpenId?, email, displayName? (only with consent)
- **CampaignInfluencer:** campaignId, influencerId, status (invited | joined), inviteToken, invitedAt, joinedAt?  (Campaign n ↔ m Influencer)
- **Video:** id, tiktokVideoId, influencerId, campaignId, postedAt, shareUrl, description, linkedBy (hashtag | manual), source
- **VideoSnapshot:** videoId, capturedAt, views, likes, comments, shares, source
- **Anomaly:** videoId, waveId?, detectedAt, timesAboveNormal. No stream number on a video.
- **Wave:** campaignId, date, size (anomalies of the campaign's videos on the same 1–2 days)
- **TimingCheck:** waveId (1:1), result (followed | came_first | no_change)
- **DailyStream:** songId, date, streams, rank, source (Romania). Missing day = no row, never zero.
- **DailySoundUsage:** songId, date, platform (tiktok | instagram), creates, views?, source
- **ControlSong:** campaignId, songId, reason, isWeak
- **LiftEstimate:** campaignId, extraStreamsPerDay, low, high, method, positiveShare? (share of bootstrap resamples with more streams = the verdict's confidence), computedAt
- **Verdict:** campaignId, liftEstimateId, kind (intermediate | final), situation (boost | stop_change | scale | cut), socialSize (box 1), reason (box 3), computedAt
- **ChatThread:** campaignId, title, createdAt  ·  **ChatMessage:** threadId, role, content, quotedVerdictBox?, createdAt
- **CityDailyMetric:** campaignId, city, country, date, tiktokViewsShare, tiktokViews, spotifyStreams, counterfactualStreams, predictedExtraStreams, isAnomaly, source
- **CityLiftEstimate:** id, campaignId, city, country, tiktokViewsShare, totalTiktokViews, extraStreamsPerDay, low, high, liftPercent, isConverting, anomalyDays, method, source, computedAt
- **VideoCityDailyView:** videoId, city, country, date, views, source  (per-video audience by city; simulated in the demo)
- **InfluencerLiftShare:** id, campaignId, influencerId, liftShare, low, high, leadProbability, confidence, cityLiftExplained, convertingViewsShare, totalViews, method, source, computedAt
- `source` everywhere: kworb | chartex | tiktok | simulated

## Conventions (Clean Code)
- Classes are nouns, methods are verbs. Never call anything Manager, Processor, Data or Info.
- Small functions that do one thing, with no flag arguments and no hidden side effects.
- Raise exceptions; don't return null/None for errors.
- Comments explain why, not how.
- Simulated or mocked data is visibly labelled in the UI and in code (`mock_` / `simulated_` prefix). Every number shown carries its source.
- Mark shortcuts with `HACKATHON SHORTCUT: <proper fix>`.
- Read every generated Prisma migration before applying it (a rename can become drop + add).

## How to take a task
1. Read the ticket: user story, acceptance criteria, how to verify.
2. Read the relevant code, this file and the matching doc in `doc/` before editing.
3. Make the smallest change that meets the criteria. Keep the scripted demo working.
4. Run the tests, plus the lift-recovery test if analysis code changed.
5. Report what changed, how to verify it, and what is mocked.

## Don't
- Don't change the Prisma schema or a port interface without saying so.
- Don't invent API endpoints, parameters or rate limits. Check the official docs and terms of use (Chartex, the chart source), or mock behind the port and flag it.
- Don't scrape while logged in, use fake accounts, get around blocks or CAPTCHAs, or store usernames or profiles. Collect sound-level data only.
- Don't download or store audio or video from TikTok or Instagram.
- Don't fill missing days with guesses.
- Don't commit secrets. Keys live in `.env`; `.env.example` lists the names.
- Don't present a per-clip stream count. We report campaign lift with a range.
- Don't add features outside the MVP scope (generation, posting for creators, library page, live releases) without a ticket.
- Don't let the chatbot compute numbers. It explains what the analysis stored, names sources, and says when data is simulated.
- Don't hand-type mock rows. Generate them with the simulator through the ports.
- Don't use SQLite-only features or a local database file: everything runs on Neon Postgres (MVP-15).

## Demo safety
- The demo runs on the Vercel URL against the seeded Neon `main` branch. Neon scales to zero after 5 min idle: open the dashboard once before going on stage. Fallback: the recorded demo video.
- `main` is always ready to demo and deploys to Vercel. Feature freeze 4 hours before the end.
