# Lift Lab hackathon work split

12 Dec 2026 · Alex · Source: [Claude Doc](https://claude.ai/artifact/4rnZDfCSa25AnaXwmsWFkR)

The project splits into 4 jobs, one owner each. Each owner is the only person who edits their own folders. Everything that crosses between jobs goes through a written contract (the Prisma schema, the API types, the analysis output) that's agreed in the first hour.

| Job | Owner | What it delivers | Folders it owns |
| --- | --- | --- | --- |
| 1. Frontend | Design lead | Every screen the label and the influencer see | `src/dashboard/app/(pages)`, `src/dashboard/components` |
| 2. Platform | \[name\] | Database, hosting, label login, campaigns, invites, the API the screens call | `src/dashboard/prisma`, `src/dashboard/app/api` (except chat and TikTok), `src/dashboard/lib` |
| 3. Analysis | \[name\] | Seeded demo data, waves, lift with range, timing, verdict | `src/backend` (Python) |
| 4. Integrations | \[name\] | TikTok login and videos, AI chatbot, the demo itself | `src/dashboard/app/api/tiktok`, `src/dashboard/app/api/chat`, `src/dashboard/lib/ai` |

**The rule that prevents conflicts:** only Job 2 changes `schema.prisma` and runs migrations. The others ask for a change and Job 2 makes it. Everyone works on their own branch and merges small PRs into `main`, which always deploys to Vercel.

## Repo layout and ownership

The repo keeps the team's current structure. `src/mobile` is deleted, because there's no phone app in the MVP. The Next.js app goes in `src/dashboard` and the Python code in `src/backend`.

```
src/
  dashboard/                  Next.js (TypeScript), deployed to Vercel
    app/(pages)/              Job 1: showcase, login, campaigns, campaigns/new, invite/[token]
    components/               Job 1: sidebar, target cards, time bar, verdict boxes, chat panel UI
    app/api/                  Job 2: auth, campaigns, invites, dashboard data
    app/api/tiktok/           Job 4: TikTok login callback, video import
    app/api/chat/             Job 4: chatbot endpoint
    lib/contracts.ts          Job 2 writes it, Jobs 1 and 4 read it (the API types)
    lib/ai/                   Job 4: CampaignExplainer (LLM + fake)
    prisma/schema.prisma      Job 2 ONLY (migrations too)
  backend/                    Job 3: Python, run from a laptop against Neon
    lift_lab/ports/ adapters/ analysis/ db/ jobs/   tests/   samples/
.env.example                  Job 2 keeps it current: DATABASE_URL, TIKTOK_*, LLM key
README.md, CLAUDE.md          Job 4 keeps them current
```

**Database:** PostgreSQL on Neon, with one branch per person for development and `main` for the demo (MVP-15). **Hosting:** Vercel, deployed from `main`.

## Job 1: Frontend (design lead)

Builds every screen from the Notion table. Starts on mock JSON that follows `lib/contracts.ts`, then swaps in the real API calls when Job 2's routes are ready. Doesn't touch the database.

- [ ] 1.1 Design system: colours, type, layout grid, one card component
- [ ] 1.2 Showcase page (static, explains the tool)
- [ ] 1.3 Label login page
- [ ] 1.4 CRM shell: sidebar with campaigns, "new campaign" and log out; main area shows the selected campaign
- [ ] 1.5 Create campaign form: title, song, artist, start date + duration, 4 target goals, influencer emails; afterwards, show the invite links to copy
- [ ] 1.6 Dashboard, influencer list: joined vs pending, a dropdown per influencer with their hashtag TikToks (views, likes, link)
- [ ] 1.7 Dashboard, 4 target cards with status (not started / in progress / completed)
- [ ] 1.8 Dashboard, time bar + "intermediate verdict" button
- [ ] 1.9 Verdict: 3 boxes (social size, conversion with range, recommendation), with a "reply" corner on hover
- [ ] 1.10 Chat panel UI: toggle button, suggested question, message list, input, quoted verdict box
- [ ] 1.11 Influencer flow: invite landing, "Login with TikTok" button, consent screen listing the fields we read, confirmation
- [ ] 1.12 "Simulated data" tag on every number from seeded data
- [ ] 1.13 Chat history list under campaigns (Could, do last)
- [ ] 1.14 City Geo-Lift ML section / page: daily city timeline (actual vs ML counterfactual streams + daily TikTok views & % share + local anomaly markers) and ranked city conversion table from `getGeoLift(campaignId)` (`GET /api/campaigns/[id]/geolift`), tagged `simulated` with production Spotify for Artists + TikTok Locations note

**Done when:** every screen works at 1440×900 against the real API on Vercel.

## Job 2: Platform (database, hosting, API)

Owns the schema, the hosting and every API route except TikTok and chat. Everyone else is blocked on 2.1–2.3, so those come first, inside the first hour.

- [ ] 2.1 Neon project, a `main` branch plus one branch per person; Vercel project linked to the repo; `.env.example`
- [ ] 2.2 `schema.prisma` with the 18 models from MVP-13 (CLAUDE.md lists them), first `prisma migrate`, shared with the team
- [ ] 2.3 `lib/contracts.ts`: the TypeScript types for every API response (campaign list, dashboard, verdict, invite), agreed with Job 1
- [ ] 2.4 Label login: seeded demo account, session cookie (HACKATHON SHORTCUT: no sign-up)
- [ ] 2.5 Campaign API: create (with targets and influencer emails), list for the sidebar, get one
- [ ] 2.6 Invites: an `inviteToken` per CampaignInfluencer, `GET /invite/[token]`, mark as joined after the TikTok login (called by Job 4)
- [ ] 2.7 Dashboard API: influencers + videos, target values, and statuses calculated from goals, time passed
- [ ] 2.8 Verdict API: read the latest Verdict + LiftEstimate; "intermediate verdict" returns the latest intermediate one (HACKATHON SHORTCUT: precomputed by Job 3, no live Python call)
- [ ] 2.9 Schema change requests from Jobs 3 and 4: one migration each, announced in the team chat
- [ ] 2.10 Real email for invites (Should; otherwise the links are copied from the screen)
- [x] 2.11 Additive City Geo-Lift schema (`CityDailyMetric`, `CityLiftEstimate`), `lib/geolift.ts`, `GET /api/campaigns/[id]/geolift`, and `getGeoLift` in `lib/api.ts` (MVP-16)

**Done when:** a campaign created on the Vercel URL shows up in Neon and in the sidebar, and the dashboard API returns the seeded data.

## Job 3: Analysis (Python, `src/backend`)

Produces all the data the dashboard shows: the seeded demo data (MVP-14) and the analysis results. It writes rows into Job 2's tables and never changes the schema. Until the schema is ready, it works on pandas DataFrames.

- [ ] 3.1 Ports: `StreamSource`, `SoundUsageSource`, `VideoStatsSource` (abstract classes)
- [ ] 3.2 Simulator adapters: daily streams for 1 campaign song + 3–5 control songs with a **known planted lift**, daily sound creates, video snapshots with a few spikes; fixed random seed; `source = simulated`
- [ ] 3.3 `seed_demo.py`: the demo label user, 2 campaigns (one finished, one running), influencers, videos, targets, all via the adapters, written to Neon
- [ ] 3.4 `analysis/anomalies.py`: per-video spike detection from snapshots, then grouping into song-level Waves
- [ ] 3.5 `analysis/lift.py`: difference-in-differences on log streams vs control songs + bootstrap range (1,000 resamples); "no clear effect" when the range includes 0
- [ ] 3.6 `analysis/timing.py`: streams 3 days after vs 3 days before each wave
- [ ] 3.7 `analysis/verdict.py`: social size × conversion → one of 4 situations + a one-sentence reason; writes intermediate and final Verdicts
- [ ] 3.8 `jobs/run_analysis.py`: runs 3.4–3.7 for a campaign and writes the results
- [ ] 3.9 `tests/test_lift_recovery.py`: the planted lift falls inside the estimated range (the jury proof)
- [ ] 3.10 `campaign_summary.json` export for the chatbot (agreed with Job 4)
- [ ] 3.11 Real adapters behind the same ports: chart streams and Chartex (Should; only shown live if time allows)
- [x] 3.12 Daily City Geo-Lift ML (`CityPanelSource`, `SimulatedCityPanelSource`, `analysis/geolift.py` two-stage `scikit-learn` Gradient Boosting on `City × Day`, Neon persistence + recovery tests, MVP-16)

**Done when:** `seed_demo.py` + `run_analysis.py` fill Neon from scratch in one command, and the recovery test passes.

## Job 4: Integrations (TikTok, AI chatbot, demo)

Owns the two parts that call outside services, plus the demo itself. Whoever has the most time left at the end also helps the others here.

- [ ] 4.1 TikTok developer app + sandbox; add 2–3 teammates as target accounts (they take up to an hour to show up)
- [ ] 4.2 `app/api/tiktok`: Login Kit OAuth (scope `video.list`), callback stores the open\_id, calls Job 2's "mark joined"
- [ ] 4.3 Video import: Display API `video.list`, filtered by the campaign hashtag, writes Video + VideoSnapshot (`source = tiktok`). If the Display API doesn't work in the sandbox, only the login stays live and the videos come from Job 3's seed
- [ ] 4.4 `lib/ai`: `CampaignExplainer` interface, an LLM implementation and a fake implementation (offline and tests)
- [ ] 4.5 `app/api/chat`: builds the campaign summary from the database (or Job 3's JSON), adds the quoted verdict box, streams the answer. System prompt rules: only numbers from the data, name sources, say when data is simulated, never "this video made X streams"
- [ ] 4.6 ChatThread / ChatMessage saving (with 1.13, Could)
- [ ] 4.7 Demo script: who clicks what, in what order, in under 3 minutes
- [ ] 4.8 Recorded demo video as the fallback (Neon scales to zero after 5 minutes idle, and the Wi-Fi can fail)
- [ ] 4.9 Keep README and CLAUDE.md current; run the two rehearsals at T−2h

**Done when:** a teammate's TikTok account joins a campaign live, and the chatbot answers "How is the campaign going?" from the real dashboard data.

## Contracts and order of work

Three contracts are the only places where jobs meet. Agree them in the first hour, and change them only by telling everyone.

| Contract | Written by | Used by | Where |
| --- | --- | --- | --- |
| Database schema (18 models) | Job 2 | Jobs 3 and 4 | `src/dashboard/prisma/schema.prisma` |
| API response types | Job 2, with Job 1 | Jobs 1 and 4 | `src/dashboard/lib/contracts.ts` |
| Campaign summary for the chatbot | Job 3, with Job 4 | Job 4 | `src/backend/lift_lab/jobs/export_summary.py` + `src/backend/samples/campaign_summary.sample.json` |

**Order of the day** (hours counted from the start of the hackathon):

1. **Hour 0–1, contracts:** Job 2 sets up Neon, Vercel and the schema. Job 1 and Job 2 agree the API types. Job 4 starts the TikTok sandbox (it takes up to an hour). Job 3 writes the simulator on DataFrames.
2. **Hour 1–3, walking skeleton:** every screen exists and shows seeded data end to end on the Vercel URL, even if it's ugly. Login → sidebar → dashboard → verdict → a fake chatbot answer.
3. **Hour 3–14, make it real, in order of demo value:** lift + verdict (Job 3), dashboard cards and verdict boxes (Job 1), real chatbot (Job 4), TikTok login (Job 4), campaign creation + invites (Jobs 1 and 2).
4. **T−4h:** feature freeze. Only bug fixes and polish after this.
5. **T−2h:** two full rehearsals, then record the fallback video.

**Git rules:** one branch per job (`job1-frontend`, `job2-platform`, `job3-analysis`, `job4-integrations`), small PRs into `main`, and someone else on the team glances at each PR before it merges. `main` always deploys and always demos.

**Open:** who takes Jobs 2, 3 and 4. The team-choices thread doesn't have names or skills yet, so fill in the owners in the table at the top.
