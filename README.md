# Lift Lab

**Did the TikTok campaign sell the song, or just get views?** Lift Lab tells a music label how much of a TikTok campaign turned into real Spotify streams, and where to put the next euro.

Live app: **https://lift-lab-dusky.vercel.app** · Demo login: `demo@liftlab.test` / `liftlab-demo`

Built at Hackstage, 12–13 December 2026.

## The story

### The problem

A Romanian label releases a song and pays a handful of TikTok creators to post with it. Two weeks later the marketing manager has a report full of views, likes and "sound creates". What the report can't say is the only thing the budget meeting asks: **did any of it turn into streams?**

Streams go up and down for many reasons: a playlist add, a radio spin, the season, a rival release. So when streams rise during a campaign, nobody knows how much of that rise the campaign caused. Budget ends up following gut feeling. Big-looking campaigns get more money even when they don't convert, and small ones that quietly work get cut.

### Who it's for

The marketing manager at a small or mid-size label in Romania, who runs creator campaigns on TikTok for a new single and has to decide, mid-campaign and after it, whether to put more money in, change the approach, or stop.

### How Lift Lab answers it

1. **The marketer sets up the campaign:** song, dates, four goals and the creators' emails. Each creator gets an invite link.
2. **Creators connect their TikTok once,** read-only. They see exactly which fields we read and agree to it. Lift Lab then follows the reach of their public posts that carry the campaign hashtag.
3. **Lift Lab compares the song with similar songs that had no campaign.** It picks 3 to 4 "control" songs that moved like ours on the Spotify charts in the 14 days before the start. During the campaign, the gap between our song and its controls is the extra streams the campaign probably caused. We give it as a range, not a single number.
4. **It checks the timing.** If streams rose *after* the days the creators posted, that supports the campaign. If they were already rising before, it doesn't.
5. **It gives a verdict in three boxes:**
   - **Social size:** was the reach big or small?
   - **Conversion:** how many extra streams a day, with a low–high range.
   - **Recommendation:** one of four situations.

   | | Streams rose | No clear rise |
   |---|---|---|
   | **Big reach** | **Scale:** repeat it bigger | **Stop or change:** the views aren't converting |
   | **Small reach** | **Boost:** it works, put more money behind it | **Cut early:** too weak for the spend |

6. **An AI assistant explains the result** in plain words, from the numbers the analysis stored. It never makes up its own numbers.

Beyond Romania, Lift Lab runs the same comparison in other European markets (for example where the diaspora listens) and shows which countries converted and which creators brought the views there.

## Guide for the jury: try it yourself

This walk-through takes about 10 minutes. Use a laptop browser.

### 1. Open the app and log in

1. Open **https://lift-lab-dusky.vercel.app**. This is the showcase page. Click **Try the demo**.
2. Log in with `demo@liftlab.test` and the password `liftlab-demo`.
3. If the first page is slow, wait a few seconds: the database sleeps when nobody uses it and wakes on the first request.

You land in the label's workspace. The sidebar on the left lists the label's campaigns, with **New campaign** at the top and **Log out** at the bottom. Each campaign shows when it ends or ended.

### 2. Create a campaign

Click **New campaign** and fill in the four parts:

| Field | What to enter |
|---|---|
| Campaign title | Anything, for example `Jury test` |
| Song and artist | Any song. If you type the exact title and artist of a song in our chart catalog (for example one of the songs already in the sidebar), the campaign uses that song's real Spotify chart history. Any other song is treated as a new release with no history yet. |
| Start date and duration | Defaults to today and 14 days. The form shows the end date. |
| Targets | Four goals, already filled in: influencers joined, campaign views, sound creates and extra streams. Change them if you like. |
| Influencer emails | One or more addresses, separated by commas or new lines. Use your own email if you want to see the invite. |

Click **Create campaign and invites**.

### 3. The page after you create it

You see **Campaign created** with:

- **The campaign hashtag**, for example `#liftlabjurytest1a2b`. Creators post with it, and Lift Lab only counts posts that carry it.
- **One invite link per creator,** with a **Copy** button and a label showing whether the email was sent.

Open one invite link in a private window to see the creator's side: the campaign, the list of fields we read from public videos and why, the consent checkbox and **Log in with TikTok**. Our TikTok app is in TikTok's sandbox, so the TikTok login itself only works for accounts we registered as testers. Everything up to that button works for anyone.

Click **Open the dashboard**.

### 4. The dashboard, and what you see until the analysis is done

A new campaign's dashboard shows:

- **Targets:** four cards, each with today's value against the goal and a status: *not started*, *in progress* or *completed*. The status is worked out live, never stored.
- **Influencers:** who joined and who is still pending. Click a creator to unfold their TikToks that carry the campaign hashtag.
- **Campaign time:** a bar from the start to the end date, showing "Day X of Y" or "Not started yet".
- **See intermediate verdict:** asks for a verdict on the data so far.

On a campaign you just created, the intermediate verdict button will answer that **there is no verdict yet**. That is on purpose: Lift Lab withholds a verdict rather than guess. A verdict needs all of the following:

- **Enough chart days:** at least 10 days of the song's Spotify chart history before the start, and at least 3 complete chart days since the start. Chart data arrives a day late.
- **Comparison songs:** at least 3 similar songs that can serve as controls.
- **TikTok activity:** at least one linked post with views. Until a creator joins and posts with the hashtag, there is nothing to compare the streams with.
- **Clear timing:** if the streams moved before the posts, the advice waits.

When those conditions are met, the intermediate verdict appears under the time bar. When the campaign's end date passes, the **final verdict appears by itself** when you open the dashboard, with no click.

### 5. See a finished analysis

Since a fresh campaign can't collect real chart days and TikTok posts during judging, the demo account already holds campaigns with a full analysis. Click a campaign in the sidebar that shows **Ended** to see its final verdict, or one that is still running and click **See intermediate verdict**.

The verdict has three boxes:

1. **Social size:** big or small reach, the TikTok views behind it and the creators who brought most of them.
2. **Conversion:** extra Spotify streams a day with its range, drawn on an axis that always shows zero. If the range includes zero, it says **No clear effect**. Below it: how often the song gained streams across 1,000 resamples, and how many countries converted.
3. **Recommendation:** Scale, Boost, Stop or change, or Cut early, with the four-situation grid and a sentence that explains why.

Under the boxes, open the details or click **See the … countries and creators** (also the **Countries and creators** tab at the top). It breaks the result down by market: the song's streams against what was expected without the campaign, and which creators' views line up with the rises in each country.

### 6. Ask the assistant about the campaign

On a campaign's **Overview** or **Countries and creators** tab, click **Ask about this campaign**. A chat panel opens on the right.

- Start with one of the suggested questions: *How is the analysis going?*, *Is the campaign turning into streams?* or *What should I do with the budget next?*
- Or click **Reply** on any verdict box. The box is quoted in the chat, and the assistant explains that box first.
- Other good questions:
  - *Why is there no verdict yet?* (on the campaign you created)
  - *Is this lift real, or could it be chance?*
  - *What does "no clear effect" mean here?*
  - *Which countries converted, and which didn't?*
  - *Should I pay the creators again for a second wave?*
  - *Explică-mi recomandarea pe scurt.* (it answers in the language you write in)

The assistant only uses the numbers Lift Lab stored for that campaign and names their source. It won't credit streams to a single video or creator, because the analysis measures the campaign as a whole. Answers can take from a few seconds up to about 40 seconds, when the assistant looks through the campaign's evidence before answering.

Every conversation is saved. Find it later in the campaign's **Chats** tab, and continue it from there.

### What is real and what is simulated

- **Real:** the Spotify chart history (Romania and 10 other European markets), which drives the stream comparison and the control songs. Some demo campaigns also use real daily TikTok sound creates from Chartex.
- **Simulated:** the demo campaigns' creators and their TikTok posts and views. Real creators would connect through the invite link, but TikTok's sandbox doesn't let outside accounts in during the hackathon. The simulated posts are generated by our simulator with a fixed seed, never typed by hand.
- **Never shown:** a stream count for a single TikTok. We report the campaign's lift with a range.

---

## For developers

Everything below is for running, seeding and deploying Lift Lab yourself.

### Demo account

The seed jobs (`seed_demo`, `seed_chart_campaigns`) create the demo login `demo@liftlab.test` / `liftlab-demo`. It only holds demo campaigns, so never put real campaign data in it. A deployment can use another account by setting `DEMO_LABEL_EMAIL` and `DEMO_LABEL_PASSWORD_HASH`.

### Repo layout

- `src/dashboard/`: Next.js (TypeScript) app with Prisma on Neon Postgres. Deployed to Vercel.
- `src/backend/`: Python seed scripts and lift analysis (`lift_lab` package, tests in `tests/`).
- `doc/`: decisions, requirements, user stories, definition of done, system design.
- `CLAUDE.md`: notes for AI coding agents.

### Quick start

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

### Catalog refresh and deployment

Apply `20261212190000_measurement_provenance` before deploying this API. Use a database branch with the earlier country migration already reviewed. That earlier migration drops the two prototype city tables. The new migration keeps existing rows. It leaves the reporting period unknown on old YouTube snapshots. Old keywords marked `kworb` stay hidden.

Run these jobs in `src/backend` with the Python environment activated.

```sh
python -m lift_lab.jobs.fetch_real_history --offline
python -m lift_lab.jobs.seed_real_history --dry-run
python -m lift_lab.jobs.seed_real_history
```

Offline mode reads local cached pages. Omit `--offline` to collect fresh pages when network access is available. The catalog import upserts observations and suggestions. It does not create login accounts or erase campaigns. Use the demo seed separately to provision a demo login. The cached bundle is ignored by Git.

The batch jobs do not run on a Vercel page request. Schedule ingestion separately for current charts. Retrain with `python -m lift_lab.jobs.train_chart_ml` from the cleaned bundle and redeploy the exported model to update anomaly detection. Check its time holdout error against the flat baseline before shipping.

### Reading the API

- Use `GET /api/songs?q=...` to inspect per-market coverage. Send the selected `songId`, title and artist together to `POST /api/campaigns`. A partial name cannot bind a recording. A new song without history remains trackable.
- Creation, dashboard and geographic responses include `analysisStatus` for live campaigns. A successful creation with `failed` still has a campaign ID. Opening the dashboard retries analysis. A missing verdict returns HTTP 404. Display the dashboard status instead of defaulting to Cut.
- `waiting_for_charts` means too few campaign days or a missing latest day. `insufficient_history` and `insufficient_controls` mean the pre-period or comparisons are inadequate. `waiting_for_social` and `timing_unclear` withhold budget advice while retaining usable chart comparisons. `ready` means a decision is available.
- Read `marketStatus` for each country and `spotifyThrough` for the latest Romanian observation. Plot Spotify alone against the matched baseline. Keep missing values blank. A two-day YouTube count belongs in a separate `youtubeSnapshot`. Autocomplete suggestions have no query volume. The catalog uses Romanian suggestions. Foreign markets do not inherit them.
- Country summaries and Romanian lift use the same fixed basket of 3–4 control recordings, matched on the preceding 14 days. The comparison needs at least 10 common pre-days and at least 3 common campaign days covering 70% of elapsed chart days. The estimate is the observed Spotify count minus the daily control baseline scaled by the mean pre-period log gap. The interval resamples blocks in both periods. It does not cover all sources of bias.
- Dates are UTC, start inclusive and end exclusive. Only complete chart days enter analysis. The live dashboard can show today's TikTok counts. A posting wave groups linked posts by day. Timing compares three matched days on either side. Anomaly markers use next-day forecasts after the training cutoff. No individual creator is credited with a stream.
- Simulated examples cover Scale (Noapte Alba), Boost (Ultimul Tren), Stop or change (Ecou) and Cut (Fara Semnal). The simulation uses a separate country panel. Python replay is limited to simulations. Live data refreshes on creation and on dashboard, geo or verdict reads.

Migrations are run by Job 2 only: `cd src/dashboard && npm run db:migrate -- --name <change>`.

### Deploy (Vercel + Neon)

1. In Neon: one project, a `main` branch for the demo and one branch per developer. Copy each branch's pooled and direct connection strings.
2. In Vercel: import the repo, set **Root Directory** to `src/dashboard`, and add the environment variables from `.env.example` (with Neon `main`'s URLs). `npm install` runs `prisma generate`, so the build needs no database.
3. Migrations don't run in the Vercel build. After a migration is merged, Job 2 runs `npm run db:deploy` with Neon `main`'s `DIRECT_URL`, then the seed if the tables were reset.
4. Every push to `main` deploys. Open the dashboard once before going on stage (Neon sleeps after 5 minutes idle).

### Team rules

- Who does what, and the branch per job: [doc/04-team/work-split.md](doc/04-team/work-split.md).
- Rules for AI agents and the team: [CLAUDE.md](CLAUDE.md).
- Only Job 2 changes the database schema.
- `main` must always demo and always deploy to Vercel. Keep PRs small.

### Spotify Daily Top Songs CSV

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
