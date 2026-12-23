import path from "node:path";
import { mkdirSync } from "node:fs";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import * as schema from "./schema";

/**
 * One database, two drivers.
 *  - DATABASE_URL set   -> Supabase (or any Postgres) through its connection pooler
 *  - DATABASE_URL empty -> PGlite, real Postgres compiled to WASM, stored in .data/db
 * Both run the same SQL migrations, so moving to Supabase is one variable.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

export const MIGRATIONS = path.join(process.cwd(), "drizzle");

export async function openDb(url = process.env.DATABASE_URL, localDir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "db")): Promise<Db> {
  if (url) {
    const [{ drizzle }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("postgres")]);
    // prepare:false is required by Supabase's transaction pooler.
    // max_pipeline:1 sends one query at a time per connection. That pooler stalls for good when queries are queued
    // up behind each other on one connection, which any page loading several things at once would do.
    return drizzle(postgres(url, { prepare: false, max: 5, max_pipeline: 1, idle_timeout: 20, connect_timeout: 10 }), { schema }) as unknown as Db;
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Add the Supabase connection string to the Vercel project.");
  const [{ drizzle }, { PGlite }, { migrate }] = await Promise.all([
    import("drizzle-orm/pglite"), import("@electric-sql/pglite"), import("drizzle-orm/pglite/migrator"),
  ]);
  if (localDir !== "memory://") mkdirSync(localDir, { recursive: true });
  const db = drizzle(new PGlite(localDir), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

const store = globalThis as unknown as { __db?: Promise<Db> };
/** Cached on globalThis so hot reloads and warm functions share one connection. */
export const getDb = () => (store.__db ??= openDb().catch((e) => { store.__db = undefined; throw e; }));
/** Lets tests swap in an in-memory database. */
export const setDb = (db: Db) => { store.__db = Promise.resolve(db); };

export { schema };
