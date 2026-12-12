# Requirements Specification — Lift Lab MVP

- **Author:** Alex
- **Scope:** Hackstage 2026 MVP (12–13 Dec 2026), Romania only
- **Decisions:** see `doc/00-discovery/decision-log.md` (MVP-01 to MVP-12)

## 1. Purpose & Scope
Lift Lab tells a label marketer whether the money spent on a TikTok and Reels campaign turned into real streams, and where to put the next euro. Today a label can report views, likes and creates, but nothing links social activity to streams, so budget follows gut feeling.

The MVP measures this for songs in Romania using public data only: the song's daily Spotify streams in the Romanian top 200, and its daily sound usage on TikTok and Instagram from Chartex. It compares the campaign song with similar songs that had no campaign (control songs), checks that streams jump after each wave of social activity, and ends with one of four decisions: boost, stop or change, scale, or cut early.

**Primary user:** label marketing manager at a small or mid label (Global Records as first case).
**Out of scope for the MVP:** real TikTok login and creator tracking (mock screen only, MVP-12), AI generation, creator library page, per-creator playlists, accounts and login, payments, markets other than Romania.

## 2. Functional Requirements

| ID | Feature | Requirement Description | Priority |
| :--- | :--- | :--- | :--- |
| FR-01 | Song selection | The marketer picks a campaign song from the Romanian top 200 history and a campaign period (start and end date). | Must |
| FR-02 | Control songs | The system suggests 3–5 control songs (similar genre or artist tier, charting in Romania, no visible campaign in the period); the marketer can accept or swap them. | Must |
| FR-03 | Stream data import | A Python script imports daily Romanian streams per song from a public chart source and stores date, song, streams, rank and source. Days off the chart are stored as missing. | Must |
| FR-04 | Social data import | A Python script imports daily TikTok and Instagram sound usage for Romania from Chartex (creates, views where available) per song, with source. Responses are cached. | Must |
| FR-05 | Wave detection | The system finds spikes ("waves") in each song's daily TikTok/Instagram activity and marks them on a timeline. | Must |
| FR-06 | Lift estimate | The system estimates the extra daily streams of the campaign song vs its control songs during the campaign period (difference-in-differences), with a range from bootstrapping. | Must |
| FR-07 | Timing check | The system checks whether streams rose after each wave rather than before, and shows the result per wave. | Must |
| FR-08 | Decision screen | The system places the campaign in one of four situations (big on social and converting → boost; big and not converting → stop or change; small and converting → scale; small and not converting → cut early) and shows a one-sentence reason with the evidence. | Must |
| FR-09 | Lift recovery test | A simulator generates daily streams with a known planted lift; the lift estimate must recover it within its range. | Must |
| FR-10 | Live releases | A screen lists the latest Romanian releases (example: the new Alex Velea album) with their current social activity and streams, and runs the same analysis on any of them. | Must |
| FR-11 | Posting mock | One clickable mock screen shows how a label would brief creators and log posts (song segment, creator, time) in the full product. Clearly labelled as a preview. | Should |
| FR-12 | Source labels | Every number shown carries its source; simulated or mocked data is labelled on screen. | Must |
| FR-13 | City Geo-Lift ML (daily) | The system pairs daily TikTok city view shares and counts with daily city Spotify streams across Romanian and EU diaspora cities, trains a two-stage Gradient Boosting ML model on the `City × Day` panel to predict daily counterfactual streams, flags local daily anomalies, and estimates per-city daily stream lift with a bootstrap range (`source = simulated` in the demo; Spotify for Artists + TikTok Location Analytics in production). | Should |

## 3. Non-Functional Requirements

| ID | Category | Requirement |
| :--- | :--- | :--- |
| NFR-01 | Demo safety | The main demo path runs on the Vercel URL against the seeded Neon `main` branch; a recorded demo video is the fallback (MVP-15). |
| NFR-02 | Performance | Any analysis screen loads in under 3 seconds on cached data. |
| NFR-03 | Explainability | The lift method can be explained in one sentence and one chart: campaign song vs control songs, before and after. |
| NFR-04 | Maintainability | The analysis depends on interfaces (stream source, sound usage source), so a public source can be swapped for a label export without touching the analysis code. |
| NFR-05 | Data hygiene | Requests respect rate limits, are cached, and stop on errors. No blocks or CAPTCHAs are bypassed. |
| NFR-06 | Responsiveness | Screens work on a 1440×900 laptop (the stage) and remain readable on a 768px tablet. |
| NFR-07 | Security | API keys live in `.env`, never in the repo. |

## 4. Domain Requirements
- **DR-01:** Lift is reported per campaign with a range, never as "this TikTok made X streams".
- **DR-02:** Social data is sound-level only: sound ID, title, artist, date, country, counts. No usernames, profiles or video files.
- **DR-03:** Social data is collected logged out, at low volume, with the source of every number recorded.
- **DR-04:** The product never rewards or buys streams (Spotify artificial-streaming rules).
- **DR-05:** A song can only be measured on days it appears in the Romanian top 200; missing days are never filled with guesses.
- **DR-06:** Terms of use of each public data source are checked before the source is used.

## 5. Known Limits (stated in the pitch)
- Daily streams, not new listeners: the public charts don't report listeners.
- Only songs in the Romanian top 200 can be measured.
- For past campaigns we don't know which creators were paid, so the measure is the song's total social activity, not paid posts alone.
- Fresh releases have little history before launch; control songs carry the proof there.
