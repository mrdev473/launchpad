import { defineConfig } from "drizzle-kit";

// drizzle-kit does not load .env.local; run through `npm run db:*` (dotenv-cli).
// Migrations use the direct (unpooled) connection, as Neon recommends.
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
