import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { route } from "@/server/http";

/** Called daily by Vercel Cron so a free Supabase project is not paused for inactivity. */
export const GET = route("public", async () => { await (await getDb()).execute(sql`select 1`); });
