# Work split (12 Dec 2026)

The full plan lives at https://claude.ai/artifact/4rnZDfCSa25AnaXwmsWFkR.

| Job | Owner | Folders |
| --- | --- | --- |
| 1. Frontend | design lead | src/dashboard/app (pages), src/dashboard/components |
| 2. Platform | TBD | src/dashboard/prisma, src/dashboard/app/api (except tiktok, chat), src/dashboard/lib (except ai) |
| 3. Analysis | TBD | src/backend |
| 4. Integrations | TBD | src/dashboard/app/api/tiktok, src/dashboard/app/api/chat, src/dashboard/lib/ai |

- Only Job 2 edits `schema.prisma` and runs migrations.
- `lib/contracts.ts` and `src/backend/lift_lab/ports` are contracts. Change them only after telling the team.
- One branch per job: job1-frontend, job2-platform, job3-analysis, job4-integrations.
- Small PRs into `main`.
- `main` always deploys to Vercel and always demos.
