# Definition of Done — Lift Lab MVP

- **Author:** Alex

A user story, feature or release of Lift Lab is **Done** only when all criteria below are satisfied:

- [ ] **Acceptance criteria:** every Given / When / Then of the story passes on the demo data.
- [ ] **Runs from a clean checkout:** one command installs and starts the Next.js app; one command runs the Python import and analysis scripts; `prisma migrate` brings the database to the current schema.
- [ ] **Code-first database:** any schema change is made in `schema.prisma` and committed with its generated migration. The migration was read before applying (no accidental drop-and-add on renames).
- [ ] **Lift recovery test passes:** on simulated data the planted lift falls inside the estimated range, and with no planted lift the range includes zero.
- [ ] **Data labelling:** every number on screen shows its source; simulated or mocked data and the creator tracking preview are labelled as such.
- [ ] **Missing data:** days off the chart or without social data show as missing, never as zero or a guess.
- [ ] **Demo works:** the main demo path works on the Vercel deployment against the seeded Neon main branch, and the recorded fallback video is up to date.
- [ ] **Data rules:** no usernames, profiles or videos stored; sources used within their terms; rate limits respected; secrets only in `.env`.
- [ ] **Code quality:** meaningful names (no Manager, Processor, Data or Info), small functions, no flag arguments, errors raised not returned as null. Shortcuts marked `HACKATHON SHORTCUT: <proper fix>`.
- [ ] **Screen check:** verified at 1440×900 (stage laptop) and 768×1024 with no clipped text or broken charts.
- [ ] **Merged and rehearsed:** merged to `main`, and the scripted demo was run end to end after the merge.
