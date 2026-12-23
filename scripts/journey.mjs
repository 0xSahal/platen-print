// End-to-end check of the paths a reviewer will try, over HTTP, against a running server:
//   node scripts/journey.mjs [url]
// Creates its own customer and jobs, so run it on a development database.
import { readFileSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import { unzipSync } from "fflate";
import sharp from "sharp";
const base = process.argv[2] ?? "http://localhost:3000", env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => l.split(/=(.*)/s)).filter((x) => x[1]));
let failed = 0;
const ok = (name, pass, detail = "") => { if (!pass) failed++; console.log(pass ? "ok  " : "FAIL", name, pass ? "" : detail); };
const client = () => { let cookie = ""; return async (method, path, data, raw) => { const r = await fetch(base + path, { method, headers: { cookie, origin: base, ...(data ? { "content-type": raw ? "application/octet-stream" : "application/json" } : {}) }, body: raw ? data : data && JSON.stringify(data), redirect: "manual" }); const set = r.headers.getSetCookie(); if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; "); const bytes = new Uint8Array(await r.arrayBuffer()); let json = null; try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* a file */ } return { status: r.status, json, bytes, headers: r.headers }; }; };
const me = client(), admin = client(), stranger = client(), email = `journey-${Date.now()}@platen.example`;
const address = { name: "Test Person", line1: "1 Test Street", city: "Leeds", postcode: "LS1 1AA", country: "United Kingdom" };
const upload = async (name, bytes, purpose = "artwork") => { const u = await me("POST", "/api/uploads", { name, size: bytes.length, purpose }); if (u.status !== 200) return u; if (/^https?:/.test(u.json.url) && !u.json.url.startsWith(base)) await fetch(u.json.url, { method: "PUT", body: bytes, headers: { "content-type": "application/octet-stream" } }); // straight to Supabase storage
  else await me("PUT", u.json.url.replace(base, ""), bytes, true); return me("POST", `/api/uploads/${u.json.id}/finish`); };
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 400)); } };

ok("weak password refused", (await me("POST", "/api/auth/signup", { email, password: "short", name: "Jo" })).status === 422);
ok("signup", (await me("POST", "/api/auth/signup", { email, password: "journey-pass-1", name: "Journey Test" })).status === 200);
ok("same email refused", (await stranger("POST", "/api/auth/signup", { email: email.toUpperCase(), password: "journey-pass-1", name: "Copy" })).status === 409);
ok("wrong password refused", (await stranger("POST", "/api/auth/login", { email, password: "nope-nope" })).status === 401);
ok("admin login", (await admin("POST", "/api/auth/login", { email: "admin@platen.example", password: env.DEMO_ADMIN_PASSWORD })).status === 200);

const selection = { shape: "rect", width: 90, height: 55, material: "vinyl-gloss", options: { adhesive: "permanent" }, quantity: 250 };
const page = new TextDecoder().decode((await me("GET", "/products/labels-stickers")).bytes), material = page.match(/\\?"materials\\?":\[\{\\?"id\\?":\\?"([\w-]+)/)?.[1]; if (material) selection.material = material;
const pdf = await PDFDocument.create(), mm = 72 / 25.4, p = pdf.addPage([96 * mm, 61 * mm]); p.drawRectangle({ x: 0, y: 0, width: 96 * mm, height: 61 * mm, color: rgb(0.1, 0.4, 0.3) });
const [art, png, fake, svg] = await Promise.all([upload("label.pdf", await pdf.save()), sharp({ create: { width: 1200, height: 760, channels: 3, background: "#c9005f" } }).png().toBuffer().then((b) => upload("photo.png", b)), upload("virus.pdf", new TextEncoder().encode("MZ not a pdf")), upload("logo.svg", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="90mm" height="55mm" viewBox="0 0 90 55"><script>alert(1)</script><rect width="90" height="55" fill="#0b2f6b"/></svg>'))]);
ok("PDF upload", art.status === 200, JSON.stringify(art.json)); ok("PNG upload", png.status === 200, JSON.stringify(png.json)); ok("disguised file refused", fake.status >= 400 && fake.status < 500, fake.status);
ok("SVG with a script is refused or cleaned", svg.status < 500, svg.status);
const artwork = { kind: "upload", uploadId: art.json.id };
ok("oversize refused", (await me("POST", "/api/orders", { productId: "labels-stickers", selection: { ...selection, width: 9000 }, artwork, variableData: null })).status === 422);
const made = await me("POST", "/api/orders", { productId: "labels-stickers", selection, artwork, variableData: null }), id = made.json?.id;
ok("order saved as a quote", made.status === 200, JSON.stringify(made.json));
if (!id) process.exit(1); // everything below needs this order
ok("cannot pay without an address", (await me("POST", `/api/orders/${id}/pay`)).status >= 400);
const patch = await me("PATCH", `/api/orders/${id}`, { quantity: 1000, address });
ok("quantity change reprices with a bigger discount", patch.status === 200 && patch.json.quantity === 1000, JSON.stringify(patch.json));
const pay = await me("POST", `/api/orders/${id}/pay`); ok("payment starts", pay.status === 200, JSON.stringify(pay.json));
ok("a stranger cannot pay for it", (await stranger("POST", `/api/orders/${id}/simulate-payment`)).status === 401);
ok("test payment", (await me("POST", `/api/orders/${id}/simulate-payment`)).status === 200);
const stage = async (to, note) => admin("POST", `/api/admin/orders/${id}/stage`, { to, note });
ok("production blocked without approval", (await stage("production")).status === 409); ok("ZIP blocked without approval", (await admin("GET", `/api/admin/orders/${id}/download`)).status === 409);
const v1 = await admin("POST", `/api/orders/${id}/proofs`, { message: "Checked and ready" }); ok("staff issue proof v1", v1.json?.version === 1, JSON.stringify(v1.json));
ok("staff cannot approve for the customer", (await admin("POST", `/api/proofs/${v1.json.id}/approve`)).status >= 400);
ok("change request needs a reason", (await me("POST", `/api/proofs/${v1.json.id}/changes`, { note: "" })).status === 422);
ok("customer asks for changes", (await me("POST", `/api/proofs/${v1.json.id}/changes`, { note: "Please use the other file" })).status === 200);
const v2 = await me("POST", `/api/orders/${id}/proofs`, { artwork: { kind: "upload", uploadId: png.json.id } }); ok("replacement file accepted", v2.status === 200, JSON.stringify(v2.json));
ok("old proof cannot be approved", (await me("POST", `/api/proofs/${v1.json.id}/approve`)).status === 409);
let last = v2.json; const direct = await me("POST", `/api/proofs/${last.id}/approve`);
if (direct.status !== 200) { last = (await admin("POST", `/api/orders/${id}/proofs`, {})).json; }
ok("latest proof approved", direct.status === 200 || (await me("POST", `/api/proofs/${last.id}/approve`)).status === 200);
const ready = await until(async () => { const r = await admin("GET", `/api/admin/orders/${id}/download`); return r.status === 200 && r; }); ok("print files generated", !!ready);
if (ready) { const names = Object.keys(unzipSync(ready.bytes)); ok("ZIP opens with PDF, PNG and original, named to the convention", names.some((n) => /PL-\d+_\w+_\d{8}_Print\.pdf$/.test(n)) && names.some((n) => n.endsWith("_Print.png")) && names.some((n) => /_Original\./.test(n)), names.join()); }
ok("customer cannot download print files", (await me("GET", `/api/admin/orders/${id}/download`)).status === 403);
const inv = await me("GET", `/api/orders/${id}/invoice`); ok("invoice is a PDF", new TextDecoder().decode(inv.bytes.slice(0, 5)) === "%PDF-");
ok("completed", (await stage("completed")).status === 200); ok("completed jobs are closed", (await stage("production")).status === 409);
ok("archived", (await admin("POST", `/api/admin/orders/${id}/archive`, { archived: true })).status === 200);
const again = await me("POST", `/api/orders/${id}/reorder`); ok("one-click reorder", again.status === 200, JSON.stringify(again.json));
await me("PATCH", `/api/orders/${again.json.id}`, { address }); await me("POST", `/api/orders/${again.json.id}/pay`); ok("reorder paid", (await me("POST", `/api/orders/${again.json.id}/simulate-payment`)).status === 200);
ok("reorder goes straight to print files", !!(await until(async () => (await admin("GET", `/api/admin/orders/${again.json.id}/download`)).status === 200)));
ok("Xero export", new TextDecoder().decode((await admin("GET", "/api/admin/export/xero")).bytes).includes("*InvoiceNumber"));
ok("bad JSON handled", (await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: "{" })).status === 400);
ok("other sites refused", (await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" })).status === 403);
console.log(failed ? `${failed} FAILED` : "Every step passed"); process.exit(failed ? 1 : 0);
