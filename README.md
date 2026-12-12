# Lift Lab

Lift Lab tells a label marketer how much of the money spent on a TikTok campaign turned into real streams, and where to put the next euro. It covers Romania only. The demo runs on simulated data, and every screen labels it as simulated.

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
5. Seed the demo data (simulated, deterministic; once, on an empty database):
   ```
   cd src/backend && python -m lift_lab.jobs.seed_demo
   ```
   Add `--dry-run` to try it without a database.
6. Run the tests:
   ```
   cd src/dashboard && npm test
   cd src/backend && python -m pytest -q
   ```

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
