import "./helpers";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import { getDb, openDb, schema, setDb } from "@/server/db";
import { seedCatalogue, seedUser } from "@/server/db/seed";
import type { Artwork, User } from "@/server/db/schema";
import { CATALOGUE } from "@/server/db/catalogue-data";
import { defaultSelection } from "@/engine/pricing";
import { approveProof, createQuote, getOrder, issueProof, markPaid, moveStage, reorder, requestChanges, searchJobs, updateQuote } from "@/server/services/orders";
import { csvSafe, generateFiles, getFile, listFiles } from "@/server/services/files";
import { beginUpload, finishUpload, previewPng, receiveUpload } from "@/server/services/uploads";
import { invoicePdf } from "@/server/services/invoice";
import { report, xeroCsv } from "@/server/services/reports";
import { proofPreview } from "@/server/services/artwork";
import { createPasswordReset, login, rateLimit, resetPassword } from "@/server/auth";
import { storage } from "@/server/storage";

const product = (id: string) => CATALOGUE.flatMap((d) => d.products).find((p) => p.id === id)!;
const sel = (id: string, quantity?: number) => { const p = product(id); return { ...defaultSelection(p.config), quantity: quantity ?? p.config.quantity.default }; };
const art = (id: string, i = 0): Artwork => ({ kind: "design", doc: structuredClone(product(id).templates[i].doc) });
let alice: User, bob: User, admin: User;

beforeAll(async () => {
  setDb(await openDb("", "memory://"));
  await seedCatalogue();
  [alice, bob, admin] = await Promise.all([
    seedUser({ email: "alice@example.com", name: "Alice", password: "test-pass-1" }), seedUser({ email: "bob@example.com", name: "Bob", password: "test-pass-2" }),
    seedUser({ email: "admin@example.com", name: "Admin", password: "test-pass-3", role: "admin" }),
  ]);
});

const paid = async (user: User, id: string, input: Parameters<typeof createQuote>[1]) => { const q = await createQuote(user, input); await markPaid(q.id, "simulated", "t", q.gross); void id; return getOrder(q.id, user); };

describe("order journey", () => {
  it("runs quote, payment, proof, changes, approval, files, completion and reorder", async () => {
    const q = await createQuote(alice, { productId: "labels-stickers", selection: sel("labels-stickers"), artwork: art("labels-stickers"), variableData: null });
    expect(q.stage).toBe("quote");
    const changed = await updateQuote(alice, q.id, { quantity: 500 });
    expect(changed.gross).toBeGreaterThan(q.gross);

    await expect(moveStage(q.id, "production", { user: admin })).rejects.toThrow(/not paid/);
    expect(await Promise.all([markPaid(q.id, "simulated", "a", changed.gross), markPaid(q.id, "simulated", "b", changed.gross)])).toEqual(expect.arrayContaining([true, false]));
    await expect(updateQuote(alice, q.id, { quantity: 1000 })).rejects.toThrow(/already been paid/);

    let o = await getOrder(q.id, alice);
    expect(o).toMatchObject({ stage: "proof" }); expect(o.proofs).toHaveLength(1);
    await expect(generateFiles(q.id)).rejects.toThrow(/unlock/);
    await expect(moveStage(q.id, "production", { user: admin })).rejects.toThrow(/not approved/);
    // Nobody but the customer can approve: not another customer, and not staff.
    await expect(approveProof(o.proofs[0].id, { user: bob })).rejects.toThrow(/not be found/);
    await expect(approveProof(o.proofs[0].id, { user: admin })).rejects.toThrow(/not be found/);

    await requestChanges(o.proofs[0].id, { user: alice }, "Bigger text");
    await expect(approveProof(o.proofs[0].id, { user: alice })).rejects.toThrow(/no longer waiting/);
    const v2 = await issueProof(q.id, { user: admin }, { artwork: art("labels-stickers"), message: "Done" });
    expect(v2.version).toBe(2);
    const v3 = await issueProof(q.id, { user: alice }, { artwork: art("labels-stickers") });
    await expect(approveProof(v2.id, { user: alice })).rejects.toThrow(/no longer waiting/);
    await approveProof(v3.id, { user: alice });
    await expect(moveStage(q.id, "completed", { user: admin })).rejects.toThrow(/not finished/);
    await expect(issueProof(q.id, { user: alice }, { artwork: art("labels-stickers") })).rejects.toThrow(/locked/);

    expect(await generateFiles(q.id)).toEqual({ done: 2, total: 2, ready: true });
    const files = await listFiles(q.id);
    expect(files.map((f) => f.name)).toEqual([expect.stringMatching(/^PL-\d+_Label_\d{8}_Print\.pdf$/), expect.stringMatching(/_Print\.png$/)]);
    await moveStage(q.id, "completed", { user: admin });

    o = await getOrder(q.id, alice);
    expect(o.proofEvents.map((e) => e.action).reverse()).toEqual(["issued", "changes_requested", "issued", "superseded", "issued", "approved"]);
    expect(o.proofEvents[0]).toMatchObject({ actor: "Alice <alice@example.com>", version: 3 });

    const again = await reorder(alice, q.id);
    expect(again).toMatchObject({ stage: "quote", reorderOf: q.id });
    await markPaid(again.id, "simulated", "c", again.gross);
    const r = await getOrder(again.id, alice);
    expect(r.stage).toBe("production"); expect(r.proofs[0].status).toBe("approved");
  });

  it("locks files again when an approval is withdrawn", async () => {
    const o = await paid(alice, "", { productId: "stamps", selection: sel("stamps"), artwork: art("stamps"), variableData: null });
    await approveProof(o.proofs[0].id, { user: alice });
    await generateFiles(o.id);
    const [f] = await listFiles(o.id);
    expect((await getFile(f.id)).id).toBe(f.id);
    await moveStage(o.id, "artwork", { user: admin }, "Wrong ink");
    expect(await listFiles(o.id)).toEqual([]);
    await expect(getFile(f.id)).rejects.toThrow(/no longer approved/);
  });

  it("keeps customers apart", async () => {
    const o = await paid(alice, "", { productId: "stamps", selection: sel("stamps"), artwork: art("stamps"), variableData: null });
    await expect(getOrder(o.id, bob)).rejects.toThrow(/not be found/);
    await expect(reorder(bob, o.id)).rejects.toThrow(/not be found/);
    expect(o.user).not.toHaveProperty("passwordHash");
  });

  it("refuses artwork the designer would never allow", async () => {
    const bad = art("labels-stickers"); if (bad.kind === "design") bad.doc.elements[0].x = -40;
    await expect(createQuote(alice, { productId: "labels-stickers", selection: sel("labels-stickers"), artwork: bad, variableData: null })).rejects.toThrow(/outside the printable area/);
    await expect(createQuote(alice, { productId: "race-numbers", selection: sel("race-numbers"), artwork: art("race-numbers"), variableData: null })).rejects.toThrow(/list of names/);
    await expect(createQuote(alice, { productId: "labels-stickers", selection: { ...sel("labels-stickers"), quantity: 3 }, artwork: art("labels-stickers"), variableData: null })).rejects.toThrow(/Quantity/);
  });
});

describe("print files", () => {
  it("writes one PDF and PNG per CSV row at the right size", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => [String(500 + i), i === 3 ? "BARTHOLOMEW FITZWILLIAM" : "ANA"]);
    const o = await paid(alice, "", { productId: "race-numbers", selection: sel("race-numbers"), artwork: art("race-numbers"), variableData: { columns: ["Number", "Name"], rows } });
    expect(o.selection.quantity).toBe(10);
    await approveProof(o.proofs[0].id, { user: alice });
    // A tiny time budget stops early; calling again finishes without repeating work.
    const first = await generateFiles(o.id, 1);
    expect(first.ready).toBe(false);
    expect(await generateFiles(o.id)).toEqual({ done: 22, total: 22, ready: true });
    const files = await listFiles(o.id);
    expect(files.filter((f) => f.rowIndex === 3).map((f) => f.name)).toEqual([expect.stringMatching(/_Row-0004-503\.pdf$/), expect.stringMatching(/_Row-0004-503\.png$/)]);

    const all = await PDFDocument.load(await storage.get(files.find((f) => f.name.includes("AllRows"))!.storageKey));
    expect(all.getPageCount()).toBe(10);
    const page = all.getPage(0), mm = (v: number) => (v * 25.4) / 72;
    expect([mm(page.getTrimBox().width), mm(page.getTrimBox().height)].map(Math.round)).toEqual([210, 180]);
    expect(Math.round(mm(page.getBleedBox().width))).toBe(216);
    const png = await sharp(await storage.get(files.find((f) => f.rowIndex === 0 && f.kind === "png")!.storageKey)).metadata();
    expect(png.width).toBe(Math.round((216 / 25.4) * 300)); expect(png.density).toBe(300);
  });
  it("neutralises spreadsheet formulas", () => { expect(csvSafe("=1+1")).toBe("'=1+1"); expect(csvSafe("-12")).toBe("-12"); });
});

describe("uploads", () => {
  const send = async (user: User, name: string, bytes: Uint8Array, purpose: "artwork" | "image" = "artwork") => {
    const u = await beginUpload(user, { name, size: bytes.length, purpose });
    await receiveUpload(user, u.id, bytes);
    return finishUpload(user, u.id);
  };
  const redPdf = async () => { const d = await PDFDocument.create(), p = d.addPage([(74 / 25.4) * 72, (74 / 25.4) * 72]); p.drawRectangle({ x: 0, y: 0, width: 999, height: 999, color: rgb(1, 0, 0) }); return d.save(); };

  it("previews PDFs in true colour and prints them as vector", async () => {
    const u = await send(alice, "label.ai", await redPdf());
    const { data } = await sharp(await previewPng(u.id, false)).raw().toBuffer({ resolveWithObject: true });
    expect([data[0], data[1], data[2]]).toEqual([255, 0, 0]);
    const o = await paid(alice, "", { productId: "labels-stickers", selection: sel("labels-stickers"), artwork: { kind: "upload", uploadId: u.id }, variableData: null });
    expect(o.stage).toBe("artwork"); expect(o.proofs).toHaveLength(0); // waits for a pre-press check
    const p = await issueProof(o.id, { user: admin });
    await approveProof(p.id, { user: alice });
    expect(await generateFiles(o.id)).toMatchObject({ ready: true, total: 3 });
    expect((await listFiles(o.id)).some((f) => f.kind === "original")).toBe(true);
  });
  it("rejects disguised, damaged and unsafe files", async () => {
    await expect(send(alice, "fake.png", Buffer.from("MZ not an image"))).rejects.toThrow(/could not read/);
    await expect(send(alice, "broken.pdf", Buffer.from("%PDF-1.4 nonsense"))).rejects.toThrow(/damaged/);
    await expect(send(alice, "x.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="file:///c:/secret.png"/></svg>'))).rejects.toThrow(/links to other files/);
    await expect(beginUpload(alice, { name: "a.exe", size: 5, purpose: "artwork" })).rejects.toThrow(/file types/);
  });
  it("does not let one customer use another's file", async () => {
    const u = await send(alice, "l.pdf", await redPdf());
    await expect(createQuote(bob, { productId: "labels-stickers", selection: sel("labels-stickers"), artwork: { kind: "upload", uploadId: u.id }, variableData: null })).rejects.toThrow(/not be found/);
  });
  it("turns logos into one ink for stamps", async () => {
    const logo = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#1144aa" } }).png().toBuffer();
    const u = await send(alice, "logo.png", logo, "image");
    const { data } = await sharp(await previewPng(u.id, true)).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 4)]).toEqual([17, 17, 17, 255]);
  });
});

describe("accounts and records", () => {
  it("logs in, limits attempts and resets passwords once", async () => {
    expect((await login("ALICE@example.com", "test-pass-1")).id).toBe(alice.id);
    await expect(login("alice@example.com", "nope")).rejects.toThrow(/do not match/);
    await expect(login("nobody@example.com", "nope")).rejects.toThrow(/do not match/);
    for (let i = 0; i < 3; i++) await rateLimit("k", 3, 5);
    await expect(rateLimit("k", 3, 5)).rejects.toThrow(/Too many/);
    const r = (await createPasswordReset("bob@example.com"))!;
    await resetPassword(r.token, "a-new-password");
    await expect(resetPassword(r.token, "again")).rejects.toThrow(/expired/);
    expect((await login("bob@example.com", "a-new-password")).id).toBe(bob.id);
    expect(await createPasswordReset("nobody@example.com")).toBeNull();
  });
  it("produces invoices, search, reports, Xero rows and proof previews", async () => {
    const o = await paid(alice, "", { productId: "trophies", selection: sel("trophies"), artwork: art("trophies"), variableData: { columns: ["Award", "Name"], rows: [["Winner", "Łukasz"]] }, reference: "100% finals" });
    expect((await PDFDocument.load(await invoicePdf(o))).getPageCount()).toBe(1);
    expect((await searchJobs({ q: "100% fin" })).rows.map((r) => r.order.id)).toEqual([o.id]);
    expect((await searchJobs({ q: "alice", stage: "quote" })).rows.every((r) => r.order.stage === "quote")).toBe(true);
    expect((await searchJobs({ product: "trophies", from: "2020-01-01", to: "2020-01-02" })).total).toBe(0);
    const rep = await report(30), db = await getDb();
    const all = await db.query.orders.findMany({ where: (x, { isNotNull }) => isNotNull(x.paidAt) });
    expect(rep.totals).toMatchObject({ orders: all.length, gross: all.reduce((s, x) => s + x.gross, 0) });
    expect(rep.families.reduce((s, f) => s + f.net, 0)).toBe(rep.totals.net);
    expect((await xeroCsv()).split("\r\n")[0]).toContain("*InvoiceNumber");
    const p = (await db.query.products.findFirst({ where: eq(schema.products.id, "trophies") }))!;
    expect((await sharp(await proofPreview(p, o.selection, o.proofs[0].artwork, { label: "PROOF v1", row: { award: "Winner", name: "Ana" } })).metadata()).width).toBe(1100);
  });
});
