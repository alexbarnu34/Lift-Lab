# User Stories — Lift Lab MVP

- **Author:** Alex
- **Primary actor:** label marketer (small or mid label, Global Records as first case)

## US-01: Pick the campaign song and period
- **As a** label marketer,
- **I want to** choose a song and the dates of its social campaign,
- **so that** Lift Lab measures the right song over the right weeks.

**Acceptance criteria**
- **Given** the song is in the Romanian top 200 history, **when** I search its title or artist, **then** it appears with its chart dates.
- **Given** I pick a start and end date, **when** the period has fewer than 7 charted days before the start, **then** I see a warning that the comparison rests on control songs.
- **Given** the song never charted in Romania, **when** I search it, **then** I am told it can't be measured yet.

## US-02: Compare with songs that had no campaign
- **As a** label marketer,
- **I want** the campaign song compared with similar songs that had no campaign,
- **so that** a good week for everyone isn't counted as my campaign's effect.

**Acceptance criteria**
- **Given** a campaign song and period, **when** I open the comparison, **then** 3–5 control songs are suggested with the reason each was chosen.
- **Given** a suggested control song, **when** I swap it, **then** the lift is recalculated.
- **Given** a control song had its own TikTok spike in the period, **when** it is suggested, **then** it is flagged as a weak control.

## US-03: See the waves of social activity
- **As a** label marketer,
- **I want to** see when the song's TikTok and Instagram activity spiked,
- **so that** I know when the campaign actually took off.

**Acceptance criteria**
- **Given** daily sound usage for Romania, **when** I open the song, **then** each wave is marked on a timeline with its date and size.
- **Given** a day with no data, **when** it is shown, **then** it is marked as missing, not zero.

## US-04: Know how many extra streams the campaign made
- **As a** label marketer,
- **I want** the extra daily streams during the campaign, with a range,
- **so that** I can tell my boss what the money turned into.

**Acceptance criteria**
- **Given** a campaign song and control songs, **when** the analysis runs, **then** I see extra streams with a low and high range and a chart of the campaign song vs the controls.
- **Given** the range includes zero, **when** the result is shown, **then** it says "no clear effect" instead of a number.
- **Given** any number on the screen, **when** I hover or tap it, **then** I see its source.

## US-05: Check that streams followed the waves
- **As a** label marketer,
- **I want to** see whether streams rose after each wave, not before,
- **so that** I trust the campaign caused it.

**Acceptance criteria**
- **Given** detected waves, **when** the timing check runs, **then** each wave shows "streams followed", "streams came first" or "no change".

## US-06: Get a decision
- **As a** label marketer,
- **I want** one clear recommendation (boost, stop or change, scale, cut early),
- **so that** I can move next week's budget without guessing.

**Acceptance criteria**
- **Given** the social size and the lift result, **when** the decision screen opens, **then** exactly one of the four situations is highlighted with a one-sentence reason.
- **Given** the situation is "big on social, not converting" or "small on social, converting", **when** it is shown, **then** the screen says this is where gut feeling usually misreads the result.

## US-07: Check the newest releases
- **As a** label marketer,
- **I want to** see how this week's new releases are doing on social and on streams,
- **so that** I can act while a campaign is still running.

**Acceptance criteria**
- **Given** releases from the last 30 days in the Romanian top 200, **when** I open the live screen, **then** each shows its recent social activity and streams.
- **Given** a new release, **when** I open it, **then** the same analysis as US-04 to US-06 runs on it.

## US-08: Preview how campaigns would run through Lift Lab (mock)
- **As a** label marketer,
- **I want to** see how creators connect their TikTok once and how their campaign posts are then tracked (MVP-12),
- **so that** I understand how the full product makes the measurement exact.

**Acceptance criteria**
- **Given** the posting preview, **when** I open it, **then** it is labelled as a preview and no real TikTok login or API call is made.

## US-09: Prove the method works (team / jury)
- **As a** developer presenting to the jury,
- **I want** a test that plants a known lift in simulated data and recovers it,
- **so that** we can answer "how do you know your number is right?"

**Acceptance criteria**
- **Given** simulated streams with a planted lift of X, **when** the lift estimate runs, **then** X falls inside the estimated range.
- **Given** simulated streams with no planted lift, **when** the estimate runs, **then** the range includes zero.

## Use case: Measure a campaign (main flow)
- **Actors:** label marketer (primary); public chart source, Chartex (secondary)
- **Preconditions:** stream and sound data for Romania are imported and cached.
- **Main success scenario:**
  1. Marketer picks a song and campaign period (US-01).
  2. System suggests control songs; marketer accepts (US-02).
  3. System shows the waves of social activity (US-03).
  4. System estimates extra streams with a range (US-04).
  5. System checks timing per wave (US-05).
  6. System shows the decision (US-06).
- **Extensions:**
  - 1a. Song never charted: system says it can't be measured.
  - 2a. No suitable control songs: system warns and falls back to before/after only, labelled as weaker evidence.
  - 4a. Range includes zero: system shows "no clear effect" and the decision "cut early" or "stop or change".
