// Prisma 7 does not load .env by itself: load src/dashboard/.env for the CLI.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Not env(): `prisma generate` must work without a database URL.
    url: process.env.DATABASE_URL ?? "",
  },
});
