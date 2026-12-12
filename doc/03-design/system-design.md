# System Design — Lift Lab MVP

> Updated 12 Dec 2026 for MVP-13 to MVP-15: the authoritative data model and layout are in /CLAUDE.md.
> Section 3a (API contracts, chatbot and chat history) added 12 Dec 2026 by Job 4.

- **Author:** Alex

## 1. Architecture Overview
A Next.js (TypeScript) web app for the screens, plus Python scripts for data import and analysis. Both share one database whose schema is defined code-first in Prisma (`schema.prisma`) and versioned with `prisma migrate`. PostgreSQL on Neon for development (one branch per developer) and for the demo (main branch); the Next.js app is hosted on Vercel (MVP-15).

```
public chart source ──┐
  (RO daily top 200)  │   python/ (import + analysis)        Next.js app
Chartex API ──────────┼──> importers ─> lift analysis ─┐     (screens + API routes)
  (sound usage, RO)   │    simulator (tests)           │            │
                      │                                ▼            ▼
                      └──────────── cache/ ──────>  Neon PostgreSQL (schema owned by Prisma)
```

**Why this split (course terms):**
- **SRP:** data import, lift analysis and decision rules are separate modules, each responsible to one actor (data, analyst, marketer).
- **DIP:** the analysis depends on interfaces `StreamSource` and `SoundUsageSource`. Concrete adapters (`ChartStreamSource`, `ChartexSoundUsageSource`, `SimulatedStreamSource`, later `LabelExportStreamSource`) are chosen only in the script's entry point.
- **Code first:** Prisma is the single source of truth for tables; Python writes into them but never changes the schema.

## 2. Repository Layout
```
src/dashboard/    Next.js app (screens, API routes, lib/, prisma/ schema + migrations), deployed to Vercel
src/backend/      Python package lift_lab: ports, adapters, analysis, db writer, jobs (seed_demo, run_analysis), tests
doc/              this folder
```

## 3. Data Model (Prisma, code first)
| Model | Fields | Notes |
| :--- | :--- | :--- |
| `Song` | id, title, artist, label, spotifyTrackId, releaseDate, chartexSoundId | |
| `DailyStream` | songId, date, streams, rank, source | Romania only. A day off the chart has no row (missing, not zero). |
| `DailySoundUsage` | songId, date, platform (tiktok, instagram), creates, views?, source | Sound-level only. |
| `Campaign` | id, songId, start, end, createdAt | |
| `ControlSong` | campaignId, songId, reason, isWeak | US-02 |
| `Wave` | campaignId, date, platform, size | US-03 |
| `LiftEstimate` | campaignId, extraStreamsPerDay, low, high, method, computedAt | US-04 |
| `TimingCheck` | waveId, result (followed, came_first, no_change) | US-05 |
| `Decision` | campaignId, situation (boost, stop_change, scale, cut), reason | US-06 |
| `ChatThread` | id, campaignId, title, createdAt | One chatbot conversation about one campaign. `title` = the first question (max 60 chars). Table `chat_thread`, deleted with its campaign. |
| `ChatMessage` | id, threadId, role (user, assistant), content, quotedVerdictBox?, createdAt | Every question and answer, ordered by createdAt. `quotedVerdictBox` = text of the verdict box the label replied to. Table `chat_message`, deleted with its thread. |

The chat tables already exist in `schema.prisma` (init migration); chat history needs **no schema change**. Only Job 4's code writes them (`lib/ai/chatHistory.ts`).

## 3a. API Contracts (`src/dashboard/lib/contracts.ts`)
The TypeScript types in `lib/contracts.ts` are the contract between the screens (Job 1), the platform routes (Job 2) and the integrations (Job 4). Change them only after telling the team. Every route answers errors as `{ "error": string }` with 400 (bad request), 401 (not logged in), 404 (not found or another label's data) or 409 (conflict).

| Route | Method | Request | Response | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `/api/auth/login` | POST | `LoginRequest` | `SessionUser` | Job 2 |
| `/api/auth/logout` | POST | | `{ ok: true }` | Job 2 |
| `/api/campaigns` | GET | | `CampaignListItem[]` | Job 2 |
| `/api/campaigns` | POST | `CreateCampaignRequest` | `CreateCampaignResponse` | Job 2 |
| `/api/campaigns/[id]` | GET | | `CampaignDetail` | Job 2 |
| `/api/campaigns/[id]/dashboard` | GET | | `CampaignDashboard` | Job 2 |
| `/api/campaigns/[id]/verdict?kind=intermediate\|final` | GET | | `VerdictView` | Job 2 |
| `/api/invite/[token]` | GET | | `InviteInfo` (public, no login) | Job 2 |
| `/api/tiktok/login?token=` | GET | invite token | redirect to TikTok | Job 4 |
| `/api/tiktok/callback` | GET | TikTok's `code`, `state` | redirect to `/invite/[token]/joined` | Job 4 |
| `/api/chat` | POST | `ChatRequest` | `ChatResponse` | Job 4 |
| `/api/chat/threads?campaignId=` | GET | | `ChatThreadSummary[]` | Job 4 |
| `/api/chat/threads/[threadId]` | GET | | `ChatThreadView` | Job 4 |

### Chatbot and chat history (Job 4)
```ts
// POST /api/chat: ask a question about one campaign. Omit threadId to start a new chat.
interface ChatRequest {
  campaignId: string;
  threadId?: string;          // continue an existing chat (from ChatResponse or ChatThreadSummary)
  message: string;            // max 2,000 characters
  quotedVerdictBox?: string;  // text of the verdict box the label clicked "reply" on
}
interface ChatResponse { threadId: string; answer: string; usedSimulatedData: boolean }

// GET /api/chat/threads?campaignId=…: the campaign's past chats for the sidebar, newest first.
interface ChatThreadSummary { id: string; title: string; createdAt: string; messageCount: number }

// GET /api/chat/threads/[threadId]: one chat with all its messages, oldest first, to reopen it in the chat panel.
interface ChatMessageView { role: "user" | "assistant"; content: string; quotedVerdictBox: string | null; createdAt: string }
interface ChatThreadView { id: string; campaignId: string; title: string; createdAt: string; messages: ChatMessageView[] }
```
- **Flow:** the chat panel sends `ChatRequest`, keeps the returned `threadId` and sends it with the next question. The sidebar lists `getChatThreads(campaignId)`; clicking one loads `getChatThread(threadId)` into the panel, and the next question continues that thread. Client helpers: `lib/api.ts` (`sendChat`, `getChatThreads`, `getChatThread`).
- **Saving:** `POST /api/chat` stores the question (with `quotedVerdictBox`) and the answer as two `ChatMessage` rows; the first question creates the `ChatThread`. Earlier messages of the thread are sent back to the model so follow-up questions keep their context.
- **Access:** all three routes need a logged-in label and only reach that label's campaigns; anything else answers 404.
- **What the model sees:** `CampaignSummaryForAI`, built from the same readers as the dashboard and verdict routes (`getCampaignDashboard`, `getLatestVerdict`), so the chatbot only repeats numbers the label already sees. It never computes numbers, names every source and says when data is simulated.
- **Model:** Claude via `LLM_API_KEY` (optional `LLM_MODEL`, default `claude-opus-5-5`). Without a key the route answers with a labelled offline fake.

## 4. Lift Method
1. **Baseline:** daily streams of the campaign song and of the control songs in the days before the campaign.
2. **Difference-in-differences:** (campaign song after − before) − (average of control songs after − before), on log streams so big and small songs compare fairly.
3. **Range:** bootstrap over days (e.g. 1,000 resamples) for a low and high bound. If the range includes zero, report "no clear effect".
4. **Timing check:** for each wave, compare streams in the 3 days after with the 3 days before.
5. **Decision:** social size (waves vs the song's own normal) × converting (range above zero) → one of four situations.
6. **Correctness:** `test_lift_recovery.py` plants a known lift in simulated streams and checks it falls inside the range.

### 4b. Daily City Geo-Lift ML Method (MVP-16, additive)
1. **Daily `City × Day` Panel:** 10 cities (Romanian hubs + EU diaspora) observed daily before and during the campaign (`tiktok_views_share`, `tiktok_views`, `spotify_streams`).
2. **Local Daily Anomalies:** per-city rolling median + MAD on daily city TikTok views flags local viral days (`is_anomaly`).
3. **Stage-1 Counterfactual ML (`GradientBoostingRegressor`):** trained strictly on pre-campaign `City × Day` rows using weekday harmonics, city baseline log-distribution, and control-song market movement to predict daily counterfactual city streams without TikTok exposure, orthogonalized by pre-campaign city residuals.
4. **Stage-2 Heterogeneous Uplift ML (`GradientBoostingRegressor` CATE):** models daily relative excess streams from 0..2-day lagged local TikTok view intensity, anchored at zero lift when exposure is zero.
5. **Per-City Range:** 500-resample finite-sample bootstrap per city produces `extraStreamsPerDay`, `low`, `high`, `liftPercent`, and `isConverting`.

## 5. Main Sequence (measure a campaign)
```
Marketer -> Next.js: pick song + period
Next.js  -> DB: create Campaign, suggest ControlSongs
Next.js  -> python run_analysis(campaign_id)   (CLI call or pre-computed for the demo)
python   -> DB: read DailyStream, DailySoundUsage
python   -> DB: write Wave, LiftEstimate, TimingCheck
Next.js  -> lib/decision: classify situation, write Decision
Next.js  -> Marketer: lift chart, waves, timing, decision
```
**Hackathon shortcut:** analyses for the demo songs are pre-computed and seeded; the "run" button reads the stored result. Proper fix: a job queue or a small Python API.

## 6. Screens
1. **Song & controls:** search a song, set the period, accept or swap control songs.
2. **Result:** campaign song vs controls chart with the range band, waves timeline, timing check per wave.
3. **Decision:** the 4-situation grid with one highlighted and a one-sentence reason.
4. **Live releases:** last 30 days of Romanian releases with social activity and streams.
5. **Creator tracking preview (mock):** creator brief, the "connect your TikTok" consent screen (only public video stats, nothing else), and the tracked posts with their reach, labelled as a preview (MVP-12).

## 7. Open Points
- Pick the public chart source and check its terms of use (kworb.net per-track pages, Soundcharts, or an Apify actor).
- Confirm Chartex returns Romania-level daily creates for the demo songs on the free tier.
- Choose the past Global Records hit for part 1 and check it and its control songs charted in Romania.
- Check the Hackstage rules on code written before the event.
- Check how the Jackpot track is judged, now that generation is out.
