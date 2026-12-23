// Awkward and hostile input, over HTTP, against a running server:
//   node scripts/edge.mjs [url]
// Creates its own customers and jobs and needs the simulated payment page, so run it on a development database.
import { readFileSync } from "node:fs";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import { unzipSync } from "fflate";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:3000";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => l.split(/=(.*)/s)).filter((x) => x[1]));
let failed = 0, passed = 0;
const ok = (name, pass, detail = "") => { if (pass) passed++; else { failed++; console.log("FAIL", name, typeof detail === "string" ? detail : JSON.stringify(detail)); } };
const clean = (name, r, ...want) => ok(name, want.length ? want.includes(r.status) : r.status < 500, `${r.status} ${r.json?.error ?? ""}`);

const runIp = `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 250)).join(".")}`; // so repeated runs do not hit the sign-up limit
function client() {
  let cookie = "";
  return async (method, path, data, o = {}) => {
    const r = await fetch(base + path, { method, redirect: "manual", headers: { cookie, origin: base, "x-forwarded-for": runIp, ...(data !== undefined ? { "content-type": o.raw ? "application/octet-stream" : "application/json" } : {}), ...o.headers }, body: data === undefined ? undefined : o.raw ? data : JSON.stringify(data) });
    const set = r.headers.getSetCookie(); if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const bytes = new Uint8Array(await r.arrayBuffer()); let json; try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* not JSON */ }
    return { status: r.status, bytes, json, headers: r.headers, text: () => new TextDecoder().decode(bytes) };
  };
}
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); } };
const me = client(), other = client(), admin = client(), anon = client(), stamp = Date.now(), email = `edge-${stamp}@platen.example`, pass = "edge-pass-1";
const address = { name: "Edge Person", line1: "1 Test Street", city: "Leeds", postcode: "LS1 1AA", country: "United Kingdom" };
const upload = async (name, bytes, purpose = "artwork", who = me) => { const u = await who("POST", "/api/uploads", { name, size: Math.max(1, bytes.length), purpose }); if (u.status !== 200) return u; await who("PUT", u.json.url, bytes, { raw: true }); return who("POST", `/api/uploads/${u.json.id}/finish`); };
const text = (o) => ({ id: "t1", type: "text", text: "Hello", font: "poppins", color: "#111111", align: "center", maxPt: 18, minPt: 6, tracking: 0, minTracking: -40, fit: true, x: 45, y: 27, w: 60, h: 15, rotation: 0, ...o });
const doc = (...elements) => ({ v: 1, background: "#ffffff", bandTop: null, bandBottom: null, elements });
const sel = { shape: "rect", width: 90, height: 55, material: "gloss-vinyl", options: { adhesive: "permanent" }, quantity: 250 };
const order = (artwork, o = {}, who = me) => who("POST", "/api/orders", { productId: "labels-stickers", selection: sel, artwork, variableData: null, ...o });
const design = (...e) => ({ kind: "design", doc: doc(...(e.length ? e : [text({})])) });
const paid = async (id) => { await me("PATCH", `/api/orders/${id}`, { address }); return me("POST", `/api/orders/${id}/simulate-payment`); };
const zipOf = async (id) => { const r = await until(async () => { const x = await admin("GET", `/api/admin/orders/${id}/download`); return x.status === 200 && x; }); return r ? unzipSync(r.bytes) : null; };
const latestProof = async (id) => (await admin("GET", `/admin/orders/${id}`)).text().match(/proofs\/([0-9a-f-]{36})\/preview/)?.[1] ?? (await me("GET", `/account/orders/${id}`)).text().match(/proofs\/([0-9a-f-]{36})\/preview/)?.[1];

/* ---------------------------------------------------------- sign up and log in */
clean("name with a NUL byte", await anon("POST", "/api/auth/signup", { email: `nul-${stamp}@platen.example`, password: pass, name: "Jo\u0000e" }), 200, 422);
clean("signup", await me("POST", "/api/auth/signup", { email, password: pass, name: "Zoë O’Brien-Łukasz" }), 200);
clean("second customer", await other("POST", "/api/auth/signup", { email: `edge2-${stamp}@platen.example`, password: pass, name: "Other" }), 200);
clean("admin login", await admin("POST", "/api/auth/login", { email: "admin@platen.example", password: env.DEMO_ADMIN_PASSWORD }), 200);
const twice = await Promise.all([1, 2, 3].map(() => client()("POST", "/api/auth/signup", { email: `race-${stamp}@platen.example`, password: pass, name: "Racer" })));
ok("three signups at once make one account", twice.filter((r) => r.status === 200).length === 1 && twice.every((r) => r.status < 500), twice.map((r) => r.status));
for (const [n, d] of [["null", null], ["array", []], ["number", 5], ["wrong types", { email: 1, password: {} }]]) clean(`login body: ${n}`, await anon("POST", "/api/auth/login", d), 422);
clean("sandboxed origin", await anon("POST", "/api/auth/login", {}, { headers: { origin: "null" } }), 403);
clean("nonsense origin", await anon("POST", "/api/auth/login", {}, { headers: { origin: "zz" } }), 403);
const pw = client(); await pw("POST", "/api/auth/login", { email, password: pass });
clean("other device signed in", await pw("GET", "/account"), 200);
clean("password change", await me("POST", "/api/me/password", { current: pass, password: "edge-pass-2" }), 200);
clean("still signed in here", await me("GET", "/account"), 200);
clean("other device signed out by a password change", await pw("GET", "/account"), 307);
clean("bad reset token", await anon("POST", "/api/auth/reset", { token: "x".repeat(43), password: "whatever-1" }), 400);

/* -------------------------------------------------------- addresses in the URL */
for (const p of ["/products/nope", "/products/%00", "/products/__proto__", "/design/nope", "/upload/nope", "/no-such-page"]) clean(`page ${p}`, await me("GET", p), 404, 400);
for (const p of ["/account/orders/abc", "/checkout/abc", "/pay/abc", `/account/orders/${crypto.randomUUID()}`, `/checkout/${crypto.randomUUID()}`]) clean(`page ${p}`, await me("GET", p), 404);
for (const q of ["w=-5&h=1e9&qty=abc&material=x&shape=y", "w=70&w=80", "qty=1e400", "w=NaN&h=Infinity", "o.adhesive=%00"]) clean(`product link ?${q}`, await me("GET", `/products/labels-stickers?${q}`), 200);
for (const q of ["design=abc", "template=abc", "order=abc", `order=${crypto.randomUUID()}`, `design=${crypto.randomUUID()}`, `template=${crypto.randomUUID()}`]) clean(`designer link ?${q}`, await me("GET", `/design/labels-stickers?${q}`));
for (const q of ["page=-1", "page=0", "page=1.5", "page=99999999999999999999", "page=abc", "from=2026-02-31", "to=275760-09-13", "from=junk&to=junk", "stage=nope", "q=%00", "q=%25_%5C'", "from=999999-01-01", "q=" + "x".repeat(3000)]) clean(`job search ?${q.slice(0, 40)}`, await admin("GET", `/admin/orders?${q}`), 200);
for (const q of ["days=abc", "days=-1", "days=1e99"]) clean(`report ?${q}`, await admin("GET", `/admin/reports?${q}`), 200);
clean("user search with a NUL byte", await admin("GET", "/admin/users?q=%00"), 200);
for (const q of ["from=2026-02-31", "from=2026-13-45", "to=9999-99-99", "from=2026-12-31&to=2026-01-01"]) clean(`Xero ?${q}`, await admin("GET", `/api/admin/export/xero?${q}`), 200, 422);
ok("gallery filter nonsense", (await anon("GET", "/work?range=nope")).status === 200);

/* ---------------------------------------------------------------- open quotes */
for (const [n, s] of [["negative", { quantity: -5 }], ["fraction", { quantity: 1.5 }], ["huge", { quantity: 1e12 }], ["zero width", { width: 0 }], ["long decimals", { width: 90.123456789 }], ["material", { material: "gold" }], ["shape", { shape: "board" }], ["options", { options: {} }]]) clean(`selection: ${n}`, await order(design(), { selection: { ...sel, ...s } }), n === "long decimals" ? 200 : 422);
clean("product that does not exist", await order(design(), { productId: "nope" }), 404); clean("product with a NUL byte", await order(design(), { productId: "a\u0000" }), 404, 422);
clean("empty design", await order({ kind: "design", doc: doc() }), 422);
clean("text off the edge", await order(design(text({ x: 0 }))), 422);
clean("emoji the font cannot draw", await order(design(text({ text: "Hi 😀" }))), 422);
clean("decomposed accents (Mac style)", await order(design(text({ text: "Zoe\u0308 Cafe\u0301" }))), 200);
clean("invisible characters and tabs", await order(design(text({ text: "Zero\u200bwidth\tand\u00a0nbsp\r\nline" }))), 200);
clean("reference with a NUL byte", await order(design(), { reference: "a\u0000b" }), 200, 422);
clean("another customer's upload", await order({ kind: "upload", uploadId: crypto.randomUUID() }), 404);
const list = (columns, rows) => order(design(text({ text: "{{name}}" })), { variableData: { columns, rows } });
clean("list: column missing", await list(["other"], Array(25).fill(["a"])), 422);
clean("list: heading twice", await list(["name", "Name"], Array(25).fill(["a", "b"])), 422);
clean("list: blank value", await list(["name"], [...Array(25).fill(["a"]), [""]]), 422);
clean("list: too few rows", await list(["name"], [["a"]]), 422);
clean("list: short rows", await list(["x", "name"], Array(25).fill(["a"])), 422);
clean("list: placeholder but no list", await order(design(text({ text: "{{name}}" }))), 422);
clean("list: placeholder named constructor", await order(design(text({ text: "{{constructor}}" })), { variableData: { columns: ["name"], rows: Array(25).fill(["a"]) } }), 422);

const q1 = (await order(design())).json.id;
clean("quote seen by a stranger", await other("GET", `/api/orders/${q1}/image`), 404); clean("quote edited by a stranger", await other("PATCH", `/api/orders/${q1}`, { quantity: 500 }), 404); clean("quote deleted by a stranger", await other("DELETE", `/api/orders/${q1}`), 404); clean("quote paid by a stranger", await other("POST", `/api/orders/${q1}/simulate-payment`), 404);
clean("pay without an address", await me("POST", `/api/orders/${q1}/simulate-payment`), 422); clean("invoice before payment", await me("GET", `/api/orders/${q1}/invoice`), 409); clean("reorder before approval", await me("POST", `/api/orders/${q1}/reorder`), 409);
clean("archive the quote", await admin("POST", `/api/admin/orders/${q1}/archive`, { archived: true }), 200);
await me("PATCH", `/api/orders/${q1}`, { address });
const pays = await Promise.all([1, 2, 3].map(() => me("POST", `/api/orders/${q1}/simulate-payment`)));
ok("three payments at once: no crash", pays.every((r) => r.status < 500), pays.map((r) => r.status));
ok("a paid job leaves the archive", (await admin("GET", `/admin/orders?q=${encodeURIComponent(email)}`)).text().includes(q1));
clean("delete a paid order", await me("DELETE", `/api/orders/${q1}`), 409); clean("edit a paid order", await me("PATCH", `/api/orders/${q1}`, { quantity: 500 }), 409);

/* --------------------------------------------------------------------- proofs */
const proof1 = await until(() => latestProof(q1), 5000);
for (const r of ["-1", "abc", "1.5", "1e99", "99"]) clean(`proof preview row=${r}`, await me("GET", `/api/proofs/${proof1}/preview?row=${r}`), 200, 404);
clean("proof seen by a stranger", await other("GET", `/api/proofs/${proof1}/preview`), 404); clean("proof approved by a stranger", await other("POST", `/api/proofs/${proof1}/approve`), 404); clean("proof approved by staff", await admin("POST", `/api/proofs/${proof1}/approve`), 404);
const both = await Promise.all([me("POST", `/api/proofs/${proof1}/approve`), me("POST", `/api/proofs/${proof1}/approve`), me("POST", `/api/proofs/${proof1}/changes`, { note: "Change it please" })]);
ok("approve, approve and change at once: exactly one wins", both.filter((r) => r.status === 200).length === 1 && both.every((r) => [200, 409].includes(r.status)), both.map((r) => r.status));

/* ---------------------------------------------------------------------- files */
clean("empty file", await upload("a.png", new Uint8Array()), 415, 422, 400); clean("wrong ending", await upload("a.exe", new Uint8Array([1])), 415); clean("no ending", await upload("artwork", new Uint8Array([1])), 415);
clean("cut-off PNG", await upload("a.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])), 422);
clean("SVG with no size", await upload("a.svg", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')));
const svg = (inner, a = 'width="90mm" height="55mm" viewBox="0 0 90 55"') => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" ${a}>${inner}</svg>`);
clean("SVG that is 1 wide and 30000 tall", await upload("tall.svg", svg('<rect width="1" height="30000"/>', 'width="1" height="30000"')), 200, 422);
clean("server alive after it", await anon("GET", "/api/health"), 200);
clean("SVG hiding a file link", await upload("x.svg", svg('<image id="a>b" href="/etc/passwd" width="9" height="9"/>')), 422);
clean("SVG hiding a file link in a filter", await upload("x.svg", svg('<filter id="f"><feImage href="secret.png"/></filter><rect width="9" height="9" filter="url(#f)"/>')), 422);
clean("SVG with a web link is fine", await upload("x.svg", svg('<a href="https://example.com"><rect width="90" height="55" fill="#0a0"/></a>')), 200);

// The printed PDF must match the approved proof even when the page is cropped or turned.
const mm = 72 / 25.4, { PDFiumLibrary } = await import("@hyzyla/pdfium"), lib = await PDFiumLibrary.init();
const pixels = async (bytes, trim) => { const d = await lib.loadDocument(Buffer.from(bytes)), r = await d.getPage(0).render({ scale: 2, render: async (o) => sharp(o.data, { raw: { width: o.width, height: o.height, channels: 4 } }).png().toBuffer() }); d.destroy(); let img = sharp(r.data); if (trim) { const m = await img.metadata(), e = Math.round(10 * mm * 2); img = sharp(await img.extract({ left: e, top: e, width: m.width - 2 * e, height: m.height - 2 * e }).toBuffer()); } return img.flatten({ background: "#fff" }).resize(40, 24, { fit: "fill" }).removeAlpha().raw().toBuffer(); };
for (const [name, setup] of [
  ["plain", (p) => p.setMediaBox(0, 0, 90 * mm, 55 * mm)],
  ["cropped", (p) => { p.setMediaBox(-50, -50, 90 * mm + 100, 55 * mm + 100); p.setCropBox(0, 0, 90 * mm, 55 * mm); }],
  ["turned 90", (p) => { p.setMediaBox(0, 0, 90 * mm, 55 * mm); p.setMediaBox(0, 0, 55 * mm, 90 * mm); p.setRotation(degrees(90)); }],
  ["turned 180", (p) => { p.setMediaBox(0, 0, 90 * mm, 55 * mm); p.setRotation(degrees(180)); }],
  ["turned 270", (p) => { p.setMediaBox(0, 0, 55 * mm, 90 * mm); p.setRotation(degrees(270)); }],
]) {
  const d = await PDFDocument.create(), p = d.addPage([90 * mm, 55 * mm]); setup(p);
  p.drawRectangle({ x: -50, y: -50, width: 600, height: 600, color: rgb(1, 0.85, 0) }); p.drawRectangle({ x: 0, y: 0, width: 45, height: 30, color: rgb(0, 0.2, 0.8) }); p.drawRectangle({ x: 70, y: 100, width: 40, height: 30, color: rgb(0.8, 0, 0) });
  const src = await d.save(), u = await upload(`${name}.pdf`, src); if (u.status !== 200) { ok(`PDF ${name}`, false, u.json); continue; }
  const id = (await order({ kind: "upload", uploadId: u.json.id })).json?.id; await paid(id);
  const v = await admin("POST", `/api/orders/${id}/proofs`, {}); await me("POST", `/api/proofs/${v.json?.id}/approve`);
  const files = await zipOf(id), out = files && Object.entries(files).find(([n]) => n.endsWith("_Print.pdf"))?.[1];
  if (!out) { ok(`PDF ${name}: files made`, false); continue; }
  const [a, b] = [await pixels(src, false), await pixels(out, true)], diff = a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;
  ok(`PDF ${name}: print matches the proof`, diff < 4, `average difference ${diff.toFixed(1)}`);
}

/* ---------------------------------------------------------------------- lists */
const names = ["José", "=1+1", "Zoe\u0308", "Łukasz", "O’Neil", "a/b\\c:d", ...Array.from({ length: 19 }, (_, i) => `Runner ${i}`)];
const l = await list(["name"], names.map((n) => [n])); clean("list with difficult names", l, 200);
if (l.json?.id) { await paid(l.json.id); const pid = await until(() => latestProof(l.json.id), 5000); await me("POST", `/api/proofs/${pid}/approve`); const files = await zipOf(l.json.id), n = Object.keys(files ?? {}); ok("one PDF and PNG each, with safe names", n.filter((x) => /rows\/.*\.pdf$/.test(x)).length === 25 && n.filter((x) => /rows\/.*\.png$/.test(x)).length === 25 && n.every((x) => /^[\w./-]+$/.test(x) && !/-\.|-_/.test(x)), n.filter((x) => !/^[\w./-]+$/.test(x) || /-\.|-_/.test(x)).slice(0, 3)); }

/* ---------------------------------------------------------------------- admin */
clean("customer on the admin API", await me("PUT", "/api/admin/settings", {}), 403);
await me("PATCH", "/api/me", { name: "=cmd()", company: "+SUM(1)", phone: null, address: { ...address, postcode: "=1+1", country: "@SUM(1)" } });
const f = (await order(design())).json.id; await me("PATCH", `/api/orders/${f}`, { address: { ...address, postcode: "=1+1", country: "@SUM(1)" } }); await me("POST", `/api/orders/${f}/simulate-payment`);
ok("no formulas in the Xero file", !/(^|,)"?[=@+]/m.test((await admin("GET", "/api/admin/export/xero")).text()), (await admin("GET", "/api/admin/export/xero")).text().match(/(^|,)"?[=@+][^,]*/m)?.[0]);
clean("product in a division that does not exist", await admin("POST", "/api/admin/products", { name: `Edge ${stamp}`, copyFrom: "stamps", division: "nope" }), 404, 422);
clean("new division with no usable letters", await admin("POST", "/api/admin/products", { name: `Edge b${stamp}`, copyFrom: "stamps", division: "stamps", newDivision: "日本" }), 422);
clean("template for a product that does not exist", await admin("POST", "/api/admin/templates", { productId: "nope", name: "Edge", selection: sel, doc: doc(text({})), sampleRow: null }), 404);
clean("template that does not exist", await admin("PATCH", `/api/admin/templates/${crypto.randomUUID()}`, { active: false }), 404);
clean("VAT of 400%", await admin("PUT", "/api/admin/settings", { currency: "GBP", vatPct: 400, deliveryPence: 0, freeDeliveryFrom: 0 }), 422);
for (const p of ["/admin", "/admin/orders", "/admin/reports", "/admin/users", "/admin/emails", `/admin/orders/${f}`]) clean(`admin page ${p} with odd names`, await admin("GET", p), 200);
clean("invoice with odd names", await me("GET", `/api/orders/${f}/invoice`), 200);
clean("server healthy at the end", await anon("GET", "/api/health"), 200);
console.log(failed ? `${failed} FAILED, ${passed} passed` : `All ${passed} edge cases passed`); process.exit(failed ? 1 : 0);
