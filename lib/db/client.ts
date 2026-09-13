/**
 * Postgres client (Neon via node-postgres + Drizzle).
 *
 * Lazily initialised so `next build` never opens a connection (route modules
 * are evaluated at build time) and a deployment without DATABASE_URL still
 * builds. Fluid Compute keeps function instances alive between requests, so
 * one module-level pool is shared; attachDatabasePool lets Vercel drain it
 * gracefully before an instance is retired.
 */

import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { attachDatabasePool } from "@vercel/functions";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

let db: Db | null = null;

export function getDb(): Db {
  if (db) return db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url, max: 5 });
  attachDatabasePool(pool);
  db = drizzle(pool, { schema });
  return db;
}

export { schema };
