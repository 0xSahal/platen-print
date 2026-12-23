import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

/**
 * Prepares a database: `npm run setup`
 *   1. creates demo passwords in .env.local if there are none (never committed)
 *   2. runs the migrations (Supabase when DATABASE_URL is set, otherwise local PGlite)
 *   3. creates the storage bucket on Supabase
 *   4. adds the catalogue, demo accounts and demo orders. Safe to run again.
 */
const ENV = ".env.local";
for (const line of existsSync(ENV) ? readFileSync(ENV, "utf8").split(/\r?\n/) : []) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^"(.*)"$/, "$1");
}
for (const key of ["DEMO_ADMIN_PASSWORD", "DEMO_CUSTOMER_PASSWORD"]) if (!process.env[key]) {
  process.env[key] = randomBytes(9).toString("base64url");
  appendFileSync(ENV, `\n${key}=${process.env[key]}`);
}

async function main() {
  const { getDb } = await import("../src/server/db");
  if (process.env.DATABASE_URL) {
    const [{ drizzle }, { migrate }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("drizzle-orm/postgres-js/migrator"), import("postgres")]);
    const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
    await migrate(drizzle(sql), { migrationsFolder: "drizzle" }); await sql.end();
  }
  await getDb();
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const { error } = await createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY).storage.createBucket(process.env.SUPABASE_BUCKET ?? "platen", { public: false, fileSizeLimit: "40MB" });
    if (error && !/exists/i.test(error.message)) throw error;
  }
  const { seedCatalogue, seedDemo, seedUser } = await import("../src/server/db/seed");
  await seedCatalogue();
  // Seeding must never email real people or call a payment provider.
  delete process.env.RESEND_API_KEY;
  const admin = await seedUser({ email: "admin@platen.example", name: "Sam Rivers", password: process.env.DEMO_ADMIN_PASSWORD!, role: "admin" });
  const customer = await seedUser({ email: "customer@platen.example", name: "Alex Morgan", company: "Northbound Coffee", password: process.env.DEMO_CUSTOMER_PASSWORD! });
  const second = await seedUser({ email: "events@platen.example", name: "Robin Shaw", company: "Fellside Events", password: process.env.DEMO_CUSTOMER_PASSWORD! });
  if (!process.argv.includes("--no-demo")) await seedDemo([customer, second], admin, (s) => console.log(s));
  console.log(`Ready. Demo logins: ${admin.email} and ${customer.email}. Their passwords are in ${ENV}.`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
