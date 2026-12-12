// Prisma 7 does not load .env by itself: load src/dashboard/.env for the CLI.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrations need Neon's direct (unpooled) URL; DATABASE_URL is the pooled one used by the app.
    // Not env(): `prisma generate` must work without a database URL (Vercel build, CI).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
