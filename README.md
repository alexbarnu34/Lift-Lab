# Lift Lab

Lift Lab compares a release's Spotify chart performance with similar recordings in each market. The Romanian comparison, linked TikTok posts and their timing inform a budget recommendation. This is observational evidence. The demo uses four explicitly simulated campaigns alongside a separate chart catalog.

## Test login

The demo label account, for trying the app:

- Email: `demo@liftlab.test`
- Password: `liftlab-demo`

The seed jobs create this account (`seed_demo`, `seed_chart_campaigns`). It only holds demo campaigns, so never put real campaign data in it. A deployment can use another account by setting `DEMO_LABEL_EMAIL` and `DEMO_LABEL_PASSWORD_HASH`.

## Repo layout

- `src/dashboard/`: Next.js (TypeScript) app with Prisma on Neon Postgres. Deployed to Vercel.
- `src/backend/`: Python seed scripts and lift analysis (`lift_lab` package, tests in `tests/`).
- `doc/`: decisions, requirements, user stories, definition of done, system design.
- `CLAUDE.md`: notes for AI coding agents.

## Quick start

1. Copy `.env.example` to `src/dashboard/.env` and to `src/backend/.env`, and fill in `DATABASE_URL` (pooled) and `DIRECT_URL` (direct) from your own Neon branch.
2. Install:
   ```
   cd src/dashboard && npm install
   cd src/backend && pip install -e ".[dev]"
   ```
3. Create the tables (applies the committed migrations; `npm install` already ran `prisma generate`):
   ```
   cd src/dashboard && npm run db:deploy
   ```
4. Run the app:
   ```
   cd src/dashboard && npm run dev
   ```
5. To populate the four simulated campaigns, run the demo seed. Rerunning replaces those demo campaigns, including their chat history.
   ```
   cd src/backend && python -m lift_lab.jobs.seed_demo
   ```
   Add `--dry-run` to try it without a database.
6. Run the tests:
   ```
   cd src/dashboard && npm test
   cd src/backend && python -m pytest -q
   ```

## Catalog refresh and deployment

Apply `20261212190000_measurement_provenance` before deploying this API. Use a database branch with the earlier country migration already reviewed. That earlier migration drops the two prototype city tables. The new migration keeps existing rows. It leaves the reporting period unknown on old YouTube snapshots. Old keywords marked `kworb` stay hidden.

Run these jobs in `src/backend` with the Python environment activated.

```sh
python -m lift_lab.jobs.fetch_real_history --offline
python -m lift_lab.jobs.seed_real_history --dry-run
python -m lift_lab.jobs.seed_real_history
```

Offline mode reads local cached pages. Omit `--offline` to collect fresh pages when network access is available. The catalog import upserts observations and suggestions. It does not create login accounts or erase campaigns. Use the demo seed separately to provision a demo login. The cached bundle is ignored by Git.

The batch jobs do not run on a Vercel page request. Schedule ingestion separately for current charts. Retrain with `python -m lift_lab.jobs.train_chart_ml` from the cleaned bundle and redeploy the exported model to update anomaly detection. Check its time holdout error against the flat baseline before shipping.

## Reading the API

- Use `GET /api/songs?q=...` to inspect per-market coverage. Send the selected `songId`, title and artist together to `POST /api/campaigns`. A partial name cannot bind a recording. A new song without history remains trackable.
- Creation, dashboard and geographic responses include `analysisStatus` for live campaigns. A successful creation with `failed` still has a campaign ID. Opening the dashboard retries analysis. A missing verdict returns HTTP 404. Display the dashboard status instead of defaulting to Cut.
- `waiting_for_charts` means too few campaign days or a missing latest day. `insufficient_history` and `insufficient_controls` mean the pre-period or comparisons are inadequate. `waiting_for_social` and `timing_unclear` withhold budget advice while retaining usable chart comparisons. `ready` means a decision is available.
- Read `marketStatus` for each country and `spotifyThrough` for the latest Romanian observation. Plot Spotify alone against the matched baseline. Keep missing values blank. A two-day YouTube count belongs in a separate `youtubeSnapshot`. Autocomplete suggestions have no query volume. The catalog uses Romanian suggestions. Foreign markets do not inherit them.
- Country summaries and Romanian lift use the same fixed basket of 3–4 control recordings, matched on the preceding 14 days. The comparison needs at least 10 common pre-days and at least 3 common campaign days covering 70% of elapsed chart days. The estimate is the observed Spotify count minus the daily control baseline scaled by the mean pre-period log gap. The interval resamples blocks in both periods. It does not cover all sources of bias.
- Dates are UTC, start inclusive and end exclusive. Only complete chart days enter analysis. The live dashboard can show today's TikTok counts. A posting wave groups linked posts by day. Timing compares three matched days on either side. Anomaly markers use next-day forecasts after the training cutoff. No individual creator is credited with a stream.
- Simulated examples cover Scale (Noapte Alba), Boost (Ultimul Tren), Stop or change (Ecou) and Cut (Fara Semnal). The simulation uses a separate country panel. Python replay is limited to simulations. Live data refreshes on creation and on dashboard, geo or verdict reads.

Migrations are run by Job 2 only: `cd src/dashboard && npm run db:migrate -- --name <change>`.

## Deploy (Vercel + Neon)

1. In Neon: one project, a `main` branch for the demo and one branch per developer. Copy each branch's pooled and direct connection strings.
2. In Vercel: import the repo, set **Root Directory** to `src/dashboard`, and add the environment variables from `.env.example` (with Neon `main`'s URLs). `npm install` runs `prisma generate`, so the build needs no database.
3. Migrations don't run in the Vercel build. After a migration is merged, Job 2 runs `npm run db:deploy` with Neon `main`'s `DIRECT_URL`, then the seed if the tables were reset.
4. Every push to `main` deploys. Open the dashboard once before going on stage (Neon sleeps after 5 minutes idle).

## Team rules

- Who does what, and the branch per job: [doc/04-team/work-split.md](doc/04-team/work-split.md).
- Rules for AI agents and the team: [CLAUDE.md](CLAUDE.md).
- Only Job 2 changes the database schema.
- `main` must always demo and always deploy to Vercel. Keep PRs small.

## Spotify Daily Top Songs CSV

For dated regional exports from Spotify Charts, keep the CSV files in a local
directory. The importer accepts names like `regional-ro-daily-2026-12-10.csv`
or `ro-daily-2026-12-10.csv`. The markets are RO, AT, DE, ES, IT, GB, FR, US,
NL, BE and IE.
Run from `src/backend`.

For authorized automated exports, install Playwright with
`python -m pip install playwright`. Run
`python -m lift_lab.jobs.download_spotify_charts --plan` to see the pilot URLs.
Run the same command without `--plan` to download one day per market into
`Downloads/SpotifyCSV`. The script opens Chrome with a dedicated local profile
for Spotify sign-in. Set `--start`, `--end` and `--directory` as needed.

```sh
python -m lift_lab.jobs.import_spotify_charts --directory path/to/exports --start 2025-12-11 --end 2026-12-10
```

The command reports missing days and short charts per market. After applying
the Spotify Charts source migration, repeat with `--apply` to import. If the
source published fewer than 200 tracks on a verified day, use `--allow-short`.
The loader uses the Spotify track ID, takes precedence over existing chart
ranks and streams for matching observations, and preserves YouTube fields.
Use chart dates in UTC and leave days when a track was outside the chart
without a Spotify observation.
