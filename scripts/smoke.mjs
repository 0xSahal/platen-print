// Loads every page as visitor, customer and admin against a running server: node scripts/smoke.mjs [url]
import { readFileSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:3000", env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => l.split(/=(.*)/s)).filter((x) => x[1]));
let bad = 0;
const login = async (email, password) => { const r = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ email, password }) }); if (!r.ok) throw new Error(`login ${email}: ${r.status} ${await r.text()}`); return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); };
const hit = async (who, cookie, path, want = 200) => { const t = Date.now(), r = await fetch(base + path, { headers: { cookie }, redirect: "manual" }), text = await r.text(), ok = r.status === want && !/Application error|digest&quot;/.test(text); if (!ok) bad++; console.log(ok ? "ok  " : "FAIL", who.padEnd(8), r.status, String(Date.now() - t).padStart(5) + "ms", path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>")); return text; };
const ids = (html, re) => [...new Set([...html.matchAll(re)].map((m) => m[1]))];
const customer = await login("customer@platen.example", env.DEMO_CUSTOMER_PASSWORD), admin = await login("admin@platen.example", env.DEMO_ADMIN_PASSWORD), other = await login("events@platen.example", env.DEMO_CUSTOMER_PASSWORD);
for (const p of ["/", "/products", "/work", "/work?range=stamps", "/login", "/signup", "/forgot", "/reset?token=x"]) await hit("visitor", "", p);
const products = ids(await (await fetch(base + "/products")).text(), /href="\/products\/([\w-]+)"/g);
for (const p of products) { await hit("visitor", "", `/products/${p}`); await hit("visitor", "", `/design/${p}`); }
await hit("visitor", "", "/account", 307); await hit("visitor", "", "/admin", 307); await hit("visitor", "", "/nope", 404); await hit("visitor", "", `/upload/${products[0]}`, 307);
const acc = await hit("customer", customer, "/account"), mine = ids(acc, /href="\/account\/orders\/([\w-]+)"/g), quotes = ids(acc, /href="\/checkout\/([\w-]+)"/g);
await hit("customer", customer, "/admin", 307);
for (const id of mine.slice(0, 5)) await hit("customer", customer, `/account/orders/${id}`);
for (const id of quotes.slice(0, 1)) { await hit("customer", customer, `/checkout/${id}`); await hit("other", other, `/checkout/${id}`, 404); }
await hit("other", other, `/account/orders/${mine[0]}`, 404);
await hit("customer", customer, `/api/orders/${mine[0]}/image`); await hit("customer", customer, "/account/settings"); await hit("customer", customer, `/upload/${products[0]}`);
const ds = await hit("customer", customer, "/account/designs"); for (const id of ids(ds, /\/api\/designs\/([\w-]+)\/image/g).slice(0, 2)) await hit("customer", customer, `/api/designs/${id}/image`);
await hit("customer", customer, "/api/admin/export/xero", 403);
for (const p of ["/admin", "/admin/orders", "/admin/orders?q=harbour&stage=production", "/admin/orders?archived=1", "/admin/products", "/admin/users", "/admin/users?q=alex", "/admin/reports", "/admin/reports?days=365", "/admin/emails", "/admin/settings", "/api/admin/export/xero", ...products.map((p) => `/admin/products/${p}`)]) await hit("admin", admin, p);
for (const id of ids(await hit("admin", admin, "/admin/orders"), /href="\/admin\/orders\/([\w-]{36})"/g)) await hit("admin", admin, `/admin/orders/${id}`);
console.log(bad ? `${bad} FAILED` : "All pages passed"); process.exit(bad ? 1 : 0);
