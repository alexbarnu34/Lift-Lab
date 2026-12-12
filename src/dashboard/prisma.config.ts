// Prisma 7 config: the CLI (migrate) uses the DIRECT Neon connection, not the pooler.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Empty is fine for `prisma generate` (Job 1 works on mocks without a DB); migrate fails loudly without it.
  datasource: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
});
