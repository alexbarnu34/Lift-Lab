# Lift Lab: notes for AI coding agents

Put this file at the root of the Lift Lab repo and keep it current. Agents read it before every task.
Scope source of truth: `doc/` (decision log MVP-01 to MVP-15, requirements, user stories, definition of done, system design).

## What we're building
Lift Lab tells a label marketer how much of the money spent on a TikTok campaign turned into real streams, and where to put the next euro. Romanian verdict with separate country comparisons. Scope = the team's label + influencer table (MVP-13):

**Label view**
1. Showcase page (static), then label login (one seeded demo account).
2. CRM: sidebar with campaigns + log out; the selected campaign's dashboard is the main view.
3. Create campaign: title, song, artist, start date + duration, 4 targets with goals, influencer emails → invite links.
4. Dashboard: influencers joined / pending, each with a dropdown of their TikToks filtered by the campaign hashtag; 4 target cards with status (not started | in progress | completed, calculated, not stored); time bar of the campaign; button for an intermediate verdict.
5. Verdict: 3 boxes (social size, conversion = lift with range, recommendation = one of 4 situations: boost, stop or change, scale, cut early). Shown automatically when the campaign ends.
6. AI chatbot panel (opened/closed by a button): an analyst agent that reads the campaign's stored results plus its evidence through read-only tools (daily streams from 14 days before the start, control songs, posting days, what-if re-run) and forms its own assessment; "reply" on a verdict box quotes it. It also writes verdict box 3's text once per verdict (the situation itself stays the fixed rule's). Chat history under campaigns (cut first if time runs short).

**Influencer view:** invite link → "Login with TikTok" (sandbox, scope `video.list`) → consent screen listing the fields we read → confirmation.

**Live measurement:** Read README.md for coverage and pending states. TypeScript uses matched Spotify controls for campaign and country comparisons. Linked TikTok posting days supply timing. The exported GBR detects next-day anomalies only. Missing data can withhold the verdict. Never infer TikTok geography or search volume from chart counts.

**Geography:** Live markets use observed Spotify chart days. The Python simulator uses four country panels stored separately in simulated_country_day. City model code remains available for tests.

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
- Replay a simulated campaign: `cd src/backend && python -m lift_lab.jobs.run_analysis --campaign-id <id>`
- Tests: `cd src/dashboard && npm test` and `cd src/backend && python -m pytest -q` (includes `tests/test_lift_recovery.py`)
- Seed demo data: `cd src/backend && python -m lift_lab.jobs.seed_demo` (add `--dry-run` to try it without a database; deterministic, simulated, MVP-14)
- Chart demo campaigns (real chart songs, simulated TikTok posts): `cd src/backend && python -m lift_lab.jobs.seed_chart_campaigns` (add `--dry-run`); needs the `20261212190000_measurement_provenance` migration on the database
- Real weekly chart history (kworb track pages, 11 markets): `cd src/backend && python -m lift_lab.jobs.fetch_weekly_history` (add `--dry-run`). Kaggle daily top-50 ranks: `python -m lift_lab.jobs.import_kaggle_daily --csv <path>`
- Deploy: Vercel project with Root Directory = src/dashboard; `npm install` runs `prisma generate` (postinstall). Migrations are NOT run in the Vercel build: Job 2 runs `npm run db:deploy` against Neon main after merging a migration.

## Architecture
```
src/dashboard/app/(pages)/   Job 1: showcase, login, campaigns, campaigns/new, invite/[token]
src/dashboard/components/    Job 1: sidebar, target cards, time bar, verdict boxes, chat panel UI
src/dashboard/app/api/       Job 2: auth, campaigns, invites, dashboard, verdict
src/dashboard/app/api/tiktok Job 4: TikTok Login Kit callback, video import
src/dashboard/app/api/chat   Job 4: chatbot endpoint
src/dashboard/lib/           Job 2: contracts.ts (API types), decision rules, target status, Prisma client
src/dashboard/lib/ai/        Job 4: CampaignExplainer (LLM agent loop + fake), CampaignEvidence + analystTools (read-only tools), verdictAssessment (box 3 text)
src/dashboard/prisma/        Job 2 ONLY: schema.prisma + migrations/ (the ONLY place the schema changes)
src/backend/lift_lab/ports/           StreamSource, SoundUsageSource, VideoStatsSource (abstract classes)
src/backend/lift_lab/adapters/        simulated (demo seed), chart source, chartex, tiktok display
src/backend/lift_lab/analysis/        anomalies.py (videos -> waves), lift.py, timing.py, verdict.py, series.py
src/backend/lift_lab/db/              writer.py (plain SQL INSERTs into the Prisma tables; never creates or alters tables)
src/backend/lift_lab/jobs/            seed_demo.py, run_analysis.py, export_summary.py, demo_dataset.py (entry points: the only place adapters are chosen)
src/backend/lift_lab/tests/  (see src/backend/tests/)
src/backend/lift_lab/analysis/geolift.py      City x Day Gradient Boosting Double-ML counterfactual & daily city lift
src/dashboard/lib/geolift.ts                  Job 2: country estimates and observed or simulated series
src/dashboard/app/api/campaigns/[id]/geolift  Job 2: GET endpoint returning daily & summary Geo-Lift ML view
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
- **LiftEstimate:** campaignId, extraStreamsPerDay, low, high, method, computedAt
- **Verdict:** campaignId, liftEstimateId, kind (intermediate | final), situation (boost | stop_change | scale | cut), socialSize (box 1), reason (box 3), computedAt
- **ChatThread:** campaignId, title, createdAt  ·  **ChatMessage:** threadId, role, content, quotedVerdictBox?, createdAt
- **SongCountryDaily:** songId, countryCode (RO | AT | DE | ES | IT | GB | FR | US | NL | BE | IE), date, spotifyStreams?, spotifyRank?, youtubeViews?, youtubeRank?, source (sparse observed chart history, youtubeWindowDays for verified snapshots, shared `songId` across countries)
- **SongKeyword:** id, songId, countryCode, keyword, rank, source (only youtube_autocomplete entries are exposed)
- **CountryLiftEstimate:** id, campaignId, country, countryCode, tiktokViewsShare, totalTiktokViews, totalKeywordSearches, topKeywords, spotifyExtraPerDay, youtubeExtraPerDay, extraStreamsPerDay, low, high, liftPercent, isConverting, anomalyDays, method, source, computedAt (evaluated in cloud via `src/dashboard/lib/ml/trained_chart_gbr.json` exported from Python `scikit-learn`)
- **SongCountryWeekly:** songId, countryCode, weekDate, spotifyStreams?, spotifyRank?, source (real weekly kworb chart rows; a week's total, never read as one day)
- **VideoCityDailyView / InfluencerLiftShare:** kept because the tables exist. VideoCityDailyView holds per-video views per COUNTRY (city = country name), simulated in the demo. Attribution is computed live per country in `lib/ml/attribution.ts` (method `lagged_view_share_country_day`).
- `source` everywhere: kworb | chartex | tiktok | simulated | kaggle (Kaggle daily top-50 ranks, Oct 2023 to Jun 2025, no streams)
- Chart and video sources are kworb | chartex | tiktok | simulated. Keyword provenance uses text. Campaign.analysisKey prevents identical rewrites. SimulatedCountryDay holds only demo panels.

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
- Don't let the chatbot compute numbers. It may investigate through the read-only tools in `lib/ai/analystTools.ts` and give its own assessment, but every number comes from the summary or a tool result computed in code; it names sources, says when data is simulated, and never changes the stored verdict (the situation comes from the fixed rule).
- Don't hand-type mock rows. Generate them with the simulator through the ports.
- Don't use SQLite-only features or a local database file: everything runs on Neon Postgres (MVP-15).

## Demo safety
- The demo runs on the Vercel URL against the seeded Neon `main` branch. Neon scales to zero after 5 min idle: open the dashboard once before going on stage. Fallback: the recorded demo video.
- `main` is always ready to demo and deploys to Vercel. Feature freeze 4 hours before the end.
