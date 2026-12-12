# System Design — Lift Lab MVP

- **Author:** Alex

## 1. Architecture Overview
A Next.js (TypeScript) web app for the screens, plus Python scripts for data import and analysis. Both share one database whose schema is defined code-first in Prisma (`schema.prisma`) and versioned with `prisma migrate`. SQLite for the demo (a single seeded file, works offline), PostgreSQL later by changing the connection string.

```
public chart source ──┐
  (RO daily top 200)  │   python/ (import + analysis)        Next.js app
Chartex API ──────────┼──> importers ─> lift analysis ─┐     (screens + API routes)
  (sound usage, RO)   │    simulator (tests)           │            │
                      │                                ▼            ▼
                      └──────────── cache/ ──────>  SQLite database (schema owned by Prisma)
```

**Why this split (course terms):**
- **SRP:** data import, lift analysis and decision rules are separate modules, each responsible to one actor (data, analyst, marketer).
- **DIP:** the analysis depends on interfaces `StreamSource` and `SoundUsageSource`. Concrete adapters (`ChartStreamSource`, `ChartexSoundUsageSource`, `SimulatedStreamSource`, later `LabelExportStreamSource`) are chosen only in the script's entry point.
- **Code first:** Prisma is the single source of truth for tables; Python writes into them but never changes the schema.

## 2. Repository Layout
```
app/              Next.js routes and screens
  songs/          US-01, US-02 song + control picker
  songs/[id]/     US-03 to US-06 waves, lift, timing, decision
  live/           US-07 latest releases
  preview/        US-08 creator tracking mock
lib/              TypeScript domain: decision rules, formatting, Prisma client
prisma/           schema.prisma + migrations/
python/
  ports/          StreamSource, SoundUsageSource (abstract classes)
  adapters/       chart source, Chartex, simulated
  analysis/       waves.py, lift.py, timing.py
  jobs/           import_streams.py, import_sound_usage.py, run_analysis.py
  tests/          test_lift_recovery.py
data/cache/       cached API and chart responses (demo runs from here)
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

## 4. Lift Method
1. **Baseline:** daily streams of the campaign song and of the control songs in the days before the campaign.
2. **Difference-in-differences:** (campaign song after − before) − (average of control songs after − before), on log streams so big and small songs compare fairly.
3. **Range:** bootstrap over days (e.g. 1,000 resamples) for a low and high bound. If the range includes zero, report "no clear effect".
4. **Timing check:** for each wave, compare streams in the 3 days after with the 3 days before.
5. **Decision:** social size (waves vs the song's own normal) × converting (range above zero) → one of four situations.
6. **Correctness:** `test_lift_recovery.py` plants a known lift in simulated streams and checks it falls inside the range.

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
