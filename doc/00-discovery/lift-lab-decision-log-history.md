# Lift Lab: decision log

This log started in the "Research product ideas" project as the Hackstage 2026 decision log. Everything up to 8 Dec 2026 is copied unchanged. Add new decisions at the bottom, dated, with what changed, why, and what it replaced.

---

**28 Nov 2026 — problem discovery across the 5 topics + Jackpot**
- Report: "Hackstage 2026: Problem Discovery Across the 5 Topics + Jackpot" (Claude Doc): https://claude.ai/artifact/4HjQCAnJioLRJW2124LhMS
- Hackathon: 12–13 Dec 2026, Bucharest, organised by Global Records Group. Applications close 7 Dec 23:59; teams of 2–6 (no solo entries).
- Cross-topic finding: the jury owns reach but lacks **proof** (sponsors, campaigns, clip → stream), **trust** (consent, labelling, CNA 116/2026, AI Act Art. 50, Suno/Believe opt-in) and **ownership** (fan data).
- Current pick: **Hook Lab**, a consent-safe testing engine for songs on TikTok/Reels (Jackpot track). The moat is the measurement data and the consent/label trail, not the generation.
- Backup: **PartnerProof**, live proof of sponsor value for Nibiru, Beach, Please! and The Drop. Third option: Nibiru Pulse (ops forecasting).
- Kill switch: switch to PartnerProof if Global Records marketing already measures clip → stream impact, or says the bottleneck is approvals or budget.
- Open facts: what Vidra Productions and WBT are; whether Nibiru is hiring a CTO; whether organisers provide an asset pack.

**28 Nov 2026 — narrowed to the Conversion Ledger (user's refinement)**
- One-pager: https://claude.ai/artifact/M2sNKeku1b6BbxaMHJB6qn
- Product: clips are uploaded through our app to the creator's TikTok inbox, and the publish_id is linked to the post_id. The song segment is logged at upload, so videos never need to be downloaded from TikTok. Each clip's TikTok stats are joined with daily streams by country to score what converts. AI generation becomes phase 2.
- Decision: the conversion database is the product; generation is a feature.
- Go / no-go question for Global Records: do they get daily per-country streams per song (Spotify Bulk API, Spotify for Artists, Believe)? If they only get monthly reports, stop or pivot to PartnerProof.
- Competitors to check: Soundlink ($2M seed, social music attribution) and Clouted ($7M seed).

**1 Dec 2026 — Edy's "Fan Quests" → NIBIRU Fan Journey (user's reframe)**
- Doc (rewritten): https://claude.ai/artifact/31nVoRVLxYijMABZRAkuK5
- Path: Fan Quests (keep people all 74 days, cross-genre festival hopping) → rejected. Then quests for days without a festival / peak-shifting → rejected by the user: peak crowds come for artists and can't be moved.
- Locked motive (user): challenges exist so the NIBIRU brand doesn't become predictable and boring across years, and to keep the fanbase close to what NIBIRU is preparing. Planner is a feature, not the problem.
- Product: one fan account that remembers each person across visits and seasons. Three layers: off-season challenges (guess headliners, vote on formats, pre-saves, winter concerts, referrals) → in-season "new for you" visit + secret unlocks + recap → levels across seasons with artist access that can't be bought.
- Global Records supplies rotating rewards (snippets, listening sessions, artist time) and gets measured fans; a shared reward currency with both sides measured. Absorbs PartnerProof and borrows Hook Lab's "measurement is the product".
- Beach, Please! included as Selly's second reason: same owner and place, BP ticket already gave free Promenade access, BP is older (6th edition in 2027) so fatigue shows first, weak BP app, 15k+ foreign fans.
- Rules: never reward streams (Spotify artificial-streaming penalties); rewarded posts may need ad labels (check with a lawyer); rewards guaranteed and announced in advance (OG 99/2000); small rooms or phone pouches for unreleased music; monthly off-season touchpoints; rewards are expiring access, not cash discounts.
- Verdict: yes for the hackathon (only idea serving Selly and Ștefan Lucian at once); not yet a company.
- Go / no-go: NIBIRU's 2026 repeat-visit rate and how many 2027 presale buyers came in 2026; whether Global Records will put artist time or unreleased snippets into rewards. Drop if NIBIRU doesn't plan to win back one-time visitors, or Global Records won't contribute.
- Choose between this and Hook Lab based on which answer comes first.

**3 Dec 2026 — Conversion Ledger tested as a global label product**
- Report: "Hook Lab Conversion Ledger: Can It Become a Global Label Product?" (Claude Doc): https://claude.ai/artifact/7mJJn8MDdr7D3pYF7ZXFbG
- Finding: no platform reports clip → stream. TikTok for Artists has no off-platform metrics; Spotify source of streams has no external bucket; Add to Music App is published only as global totals. Only lift measurement is possible.
- Reframe: sell campaign lift with a confidence range, not per-clip scores. New name for the strongest version: **Lift Lab** (stagger creator posts by country/time as controls; read against Bulk API daily country streams / new listeners).
- Research: TikTok's effect on streams is concentrated in viral songs; little change for the long tail (Winkler et al. 2026). Studies of the UMG exit disagree on sign → per-clip precision is not credible.
- Competitors: Soundlink = paid Meta ads + Spotify OAuth, 20% fee on spend (deterministic, paid only). Clouted = distribution, no published measurement. Chartmetric = correlation only.
- Channel insight: Believe owns 25% of Global Records; distributors hold licensor data for thousands of small labels → B2B2B path out of the well. Charge on campaign spend/experiments, not dashboard seats (tarpit).
- Verdict: yes for the hackathon; not a fundable global company until (1) data access via a channel, (2) lift detectable with a range excluding zero in 3 of 5 past campaigns, (3) a marketer moves budget because of a readout.
- This week: ask Global Records which daily data they get and from whom; overlay one past campaign on daily country streams before 12 Dec. If no visible bump on their best campaign → pivot to NIBIRU Fan Journey or PartnerProof.

**3 Dec 2026 (later) — prototype design discussion in chat, then 28 Nov vs 3 Dec comparison**
- Added today: decision layer (4 situations: big+converting → boost; big+not converting → stop/change hook; small+converting → scale; small+not → cut); three measurement layers (precise sample: creator "songs from my videos" library page + one Spotify playlist per creator visible in Spotify for Artists Playlists tab + Instagram comment-to-DM; tagged campaign versions/ISRC; statistical lift); findability fixes (pinned comment with exact searchable name, Sound ID claiming, title matches hook lyric).
- Platform limits found: TikTok/Instagram comment links not clickable; TikTok bio link needs 1,000 followers; TikTok Content Posting API unaudited = 5 users/24h, private accounts only (apply for audit now); Spotify Web API extended access needs 250k MAU since May 2025 (use Spotify for Artists playlist stats or a partner instead of Spotify login).
- Correction: modified-audio matching exists (Pex, acquired by Vobile) → moat is label data + calibrated conversion model + creator workflow, not fingerprinting.
- History of attempts: analytics-only companies get absorbed (Trendpop→Collab, Sodatone→WMG, Next Big Sound shut 2021); link tools commoditise (smartURL closed 2023, Koji closed 2024, ToneDen standalone closed 1 Dec 2026, Linkfire acquired by Co_Made May 2026); survivors take a cut of spend (Soundlink 20%, SongPush ~25%) or sit inside distributors (Feature.fm, Show.co). No one found combining creator library page + per-creator playlists + staggered country tests on label data.
- Kept from 28 Nov: controlled core (clips go through our app, segment logged at upload, no downloading from TikTok); daily per-country data as the go/no-go; generation as the visible Jackpot-track feature.
- Changed on 3 Dec: per-clip score → campaign lift with a range; add the decision screen; one precise route (library page) as demo; pricing = cut of spend/per experiment via distributor. Parked for after the hackathon: Sound ID scanning, tagged versions, cross-channel comparison, Instagram DM.
- **LOCKED by the user (3 Dec, 18:29): the merged version** = post through app (segment logged at upload) → staggered country/time plan → lift in new listeners per country with a range on a real past song → 4-situation decision screen → generate more of what converted (Jackpot fit) → creator library page + per-creator Spotify playlist as the one precise route.
- User's hope: if TikTok exposes per-post "Add to Music App" saves, analysis gets much more precise. Caveat noted: not 100% (search route stays invisible, under 1/3 of TikTok users have used the button, a save is not a stream, likely aggregate-only for privacy), and it would also be free to every label via TikTok for Artists → design the model to ingest it as one more calibration signal; moat stays in experiments + label stream data + decisions.

**3 Dec 2026 (evening) — GlobalStage AI (Beach, Please! internationalisation) tested against project criteria**
- Report (Claude Doc): https://claude.ai/artifact/3keomCJX7Z3WeNfJpJwjtE
- Idea tested: 5-module platform (Market Intelligence, AI Partner Matching, Travel Intelligence, Campaign Builder, Revenue Simulator) to bring foreign fans to BP; pitch framed against Rolling Loud.
- Key facts: BP foreign visitors ~15k (2025) → ~30k (2026) with no such tool; organisers credit Playboi Carti's scarce EU dates. 2025 top foreign origins: Germany, UK, Spain, Netherlands, Dominican Republic (not Poland). UNTOLD already 30%+ foreign. Rolling Loud's foreign editions shrank (Portugal 55k → 20k tickets then ended; Europe skipped 2025; Australia 2026 cancelled); Wireless 2026 cancelled.
- Claim errors in the pitch: accommodation €150/5 nights vs studios 1,500 lei/night during the festival (~10× off); pass €150 vs GA from €165; 8% landing → purchase is optimistic (at 2%: ROAS 2.3×); fake Poland #1 ranking would contradict BP's own data in front of Selly and Mihai Ionică.
- Competition: Ticket Fairy (referral codes, AI agents), Hive (AI campaign assistants, $27m, 18 Nov 2026), Ticketmaster audience tools, Platinumlist Artist Intelligence (closest proxy); Festicket collapsed owing £22.5m (packages = tarpit; never hold money).
- Verdict: not fundable; OK as a demo but weaker than Lift Lab → **don't switch; Lift Lab stays the main pick**. If revived, build only C "Scarcity Booking Radar" (artist's scarcity of EU dates × listener geography → expected foreign visitors, backtest Travis 2024 / Carti 2026) or A "Foreign Partner Ledger" as a module of NIBIRU Fan Journey.
- Kill switch: drop if BP already tracks foreign buyers by country/channel, or says the bottleneck is accommodation/capacity, not demand.
- This week: ask BP for 2026 foreign buyers by country and channel before 7 Dec; ask 3–5 foreign attendees what nearly stopped them (if accommodation → idea B "Real Trip Cost").

---

**5 Dec 2026 — team confirms Lift Lab; registration text written**
- User: "lift lab it will remain." Registration description written in 280 words and in 592 characters (the short version is in the handoff doc, section 3).

**7 Dec 2026 — free data sources for sound usage (from the "AI in data analysis" chat)**
- Doc: "Free Data Sources for the Music-Sound Prototype": https://claude.ai/artifact/93w48VGrBuxvpP5uBCd6Ys
- Setup: Chartex API as the main source (free for prototypes; a commercial agreement is needed for a paid product), one data-provider API (ScrapeCreators, Apify, EnsembleData) cross-checked weekly, and an open-source library (TikTokApi, pyktok) as a fallback. Sound-level data only, collected logged out at low volume. About $0–20 a month at prototype scale.
- Role in Lift Lab (Claude's suggestion, not yet decided by the team): a context signal for the lift model (organic creations per country, contamination of control countries), not the core product.

**8 Dec 2026 — moved to a dedicated product project**
- Lift Lab work continues in its own project with merged instructions (research lenses plus software engineering). The "Research product ideas" project goes back to researching new ideas only.

**8 Dec 2026 (evening) — MVP scope decided (thread "Define the MVP scope")**
- Full table: `mvp-scope/doc/00-discovery/decision-log.md` (MVP-01 to MVP-11).
- Client: label marketer at small/mid labels, Global Records first. Promise: how much of the social campaign spend turned into real streams, and where the next euro goes.
- MVP is Romania only, on public data (Spotify RO daily top 200 + Chartex sound counts). Metric: daily streams, not new listeners.
- RULE CHANGES: country controls → control songs + timing waves; posting through the app → mock screen + pitch slide; generation dropped; creator library page and per-creator playlists dropped.
- Demo: a past Global Records hit, then the same analysis on the latest releases (example: new Alex Velea album).
- Stack: Next.js + Python analysis scripts, Prisma code-first schema with migrations, SQLite for the demo.

**9 Dec 2026 — creators connect TikTok instead of posting through our app (MVP-12, thread "Get TikTok clip data from a link")**
- RULE CHANGE: the influencer signs in to Lift Lab once with "Login with TikTok" (read-only, scope `video.list`), then posts in the TikTok app as usual. We follow the reach of their public posts through TikTok's Display API. Replaces "clips are uploaded through our app to the creator's TikTok inbox".
- Data we keep: open_id + per-video views, likes, comments, shares, read daily. No name, avatar, followers, DMs or private videos; delete on disconnect. A pre-consent screen in our app says exactly this.
- Trade-offs: no sound ID or song segment per post from the official API → campaign hashtag or the creator pastes the clip link. Stats are totals, so we snapshot daily. Needs a TikTok developer app and app review; until then only test accounts.
- Findings: oEmbed works for any public link but has no counts; Research API is non-commercial; data providers (ScrapeCreators, Apify) give counts + sound ID for any link (demo fallback).
- MVP: still a mock screen + pitch slide, now showing "connect your TikTok" and the tracked posts.

**11 Dec 2026 — MVP scope v2: centered on the team's label + influencer table (thread "Review technical prep in Notion")**
- Source: the "MVP scope" table on the Notion page "Hackstage AI" (label view: showcase, login, CRM with campaign sidebar, create campaign with targets and influencer emails, dashboard with influencers + hashtag TikToks, 4 target cards with status, time bar, intermediate/final verdict in 3 boxes, chatbot, chat history; influencer view: invite link → TikTok login → consent to listed data → confirmation).
- RULE CHANGES: the label and influencer flow is built for real instead of one mock screen (replaces MVP-07/08 "no own TikToks in the MVP, posting mock only"); live releases screen and top-200 song picker dropped (FR-01, FR-10); AI chatbot over stored campaign data added (explains, never computes the lift).
- Kept: lift method (control songs + DiD + bootstrap), 4 situations, Romania only, source labels, offline seeded demo.
- Proposed, to confirm with the team: one seeded completed campaign on a real past Global Records hit (real streams + Chartex) + one campaign created live on simulated data; 4 targets = influencers joined, campaign views, sound creates, extra streams; per-video anomalies grouped into song-level waves (no per-video stream claims).
- Doc: https://claude.ai/artifact/2yW2J3UvkvoUPHNKprgPAs

**12 Dec 2026 — demo runs on seeded mock data (Alex, thread "Review technical prep in Notion")**
- The demo database is populated mostly with mock data, because a full real data set for one analysis is hard to collect in 24 h. The real fetchers (chart streams, Chartex, TikTok Display API) are built and wired, but the demo reads what was inserted.
- Replaces the proposal of 11 Dec to seed one completed campaign on real past Global Records data. Conditions suggested: generate mocks with the simulator (known planted lift) behind the same ports, label simulated data on screen, keep the lift-recovery test as the credibility proof.
