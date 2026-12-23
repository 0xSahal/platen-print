import { createHash } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import Papa from "papaparse";
import { rowsToRecords, variablesIn } from "@/engine/preflight";
import { pieceFor, renderPaints } from "@/engine/render";
import type { Row } from "@/engine/types";
import { orderDirectory, outputName, rowLabel } from "@/engine/naming";
import { getDb, schema } from "../db";
import { AppError, notFound } from "../errors";
import { buildPdf, dataUrl, rasterise, type PrintableMap } from "../print";
import { storage } from "../storage";
import { paintArtwork } from "./artwork";
import { orderNo } from "./orders";
import { getUpload, loadPrintables, previewPng } from "./uploads";

const { orders, printFiles, proofs } = schema;
type Kind = "pdf" | "png" | "csv" | "original";
interface Target { name: string; kind: Kind; row: number | null; make: () => Promise<Uint8Array> }

const MIME: Record<Kind, string> = { pdf: "application/pdf", png: "image/png", csv: "text/csv", original: "application/octet-stream" };

/** Cells starting with = + - @ would run as formulas in Excel, so they are quoted. */
export const csvSafe = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v) ? `'${v}` : v);

/** Everything one approved job must produce, in order. Names are stable, so a stopped run can pick up where it left off. */
async function plan(orderId: string) {
  const order = await (await getDb()).query.orders.findFirst({ where: eq(orders.id, orderId), with: { product: true } });
  if (!order) throw notFound("That order");
  if (!order.approvedProofId) throw new AppError(409, "Print files unlock when the customer approves a proof");
  const proof = (await (await getDb()).query.proofs.findFirst({ where: eq(proofs.id, order.approvedProofId) }))!;
  const { product, selection } = order, { config } = product, piece = pieceFor(config, selection), { artwork, variableData } = proof;
  const name = (output: string, ext: string) => outputName({ order: orderNo(order), product: product.code, date: proof.createdAt, output, ext });
  const rows: (Row | undefined)[] = variableData ? rowsToRecords(variableData) : [undefined];
  const pxWidth = ((config.bleed * 2 + selection.width) / 25.4) * config.dpi;

  let printables: Promise<PrintableMap> | undefined;
  const hrefs = new Map<string, string>();
  const paintsFor = (row?: Record<string, string>) => paintArtwork(artwork, piece, row);
  const embeds = async () => (printables ??= paintsFor(rows[0]).then((p) => loadPrintables(p, piece.mono)));
  const pdf = async (list: typeof rows, title: string) => buildPdf({ title, piece, cutLine: config.cutLine, pages: await Promise.all(list.map(paintsFor)), printables: await embeds() });
  const png = async (row?: Record<string, string>) => {
    const paints = await paintsFor(row);
    for (const p of paints) if (p.kind === "image" && !hrefs.has(p.uploadId)) hrefs.set(p.uploadId, dataUrl(await previewPng(p.uploadId, piece.mono)));
    return rasterise(renderPaints(paints, piece, { mode: "print", hrefFor: (id) => hrefs.get(id) }), pxWidth, config.dpi);
  };

  const targets: Target[] = [];
  if (!variableData) {
    const a = name("Print", "pdf");
    targets.push({ name: a, kind: "pdf", row: null, make: () => pdf([undefined], a) }, { name: name("Print", "png"), kind: "png", row: null, make: () => png() });
    if (artwork.kind === "upload") {
      const u = await getUpload(artwork.uploadId);
      targets.push({ name: name("Original", u.storageKey.split(".").pop()!), kind: "original", row: null, make: () => storage.get(u.storageKey) });
    }
  } else {
    const key = artwork.kind === "design" ? variablesIn(artwork.doc)[0] : "", all = name("AllRows", "pdf");
    targets.push({ name: all, kind: "pdf", row: null, make: () => pdf(rows, all) });
    targets.push({ name: name("Data", "csv"), kind: "csv", row: null, make: async () => Buffer.from("\ufeff" + Papa.unparse({ fields: variableData.columns, data: variableData.rows.map((r) => r.map(csvSafe)) })) });
    rows.forEach((row, i) => {
      const label = rowLabel(i, row?.[key] ?? ""), file = name(label, "pdf");
      targets.push({ name: file, kind: "pdf", row: i, make: () => pdf([row], file) }, { name: name(label, "png"), kind: "png", row: i, make: () => png(row) });
    });
  }
  return { order, proof, targets, dir: orderDirectory(orderNo(order), proof.version) };
}

/**
 * Generates print files until finished or out of time, then reports progress.
 * Runs in the background after approval; the admin page calls it again if a
 * very large merge needs more than one serverless invocation.
 */
export async function generateFiles(orderId: string, budgetMs = 240_000) {
  const start = Date.now(), db = await getDb(), { order, proof, targets, dir } = await plan(orderId);
  if (order.filesReadyAt) return { done: targets.length, total: targets.length, ready: true };
  const have = new Set((await db.select({ name: printFiles.name }).from(printFiles).where(eq(printFiles.proofId, proof.id))).map((f) => f.name));
  let done = have.size;
  for (const t of targets) {
    if (have.has(t.name)) continue;
    if (Date.now() - start > budgetMs) return { done, total: targets.length, ready: false };
    await new Promise((r) => setTimeout(r, 15)); // rendering is CPU-bound, so let waiting requests through between files
    const bytes = await t.make(), storageKey = `${dir}/${t.name}`;
    await storage.put(storageKey, bytes, MIME[t.kind]);
    await db.insert(printFiles).values({ orderId, proofId: proof.id, kind: t.kind, rowIndex: t.row, name: t.name, storageKey, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }).onConflictDoNothing();
    done++;
  }
  // Only mark ready if this proof is still the approved one.
  await db.update(orders).set({ filesReadyAt: new Date() }).where(and(eq(orders.id, orderId), eq(orders.approvedProofId, proof.id), isNull(orders.filesReadyAt)));
  return { done, total: targets.length, ready: true };
}

/** Files for the approved proof only. Without an approval this is always empty. */
export async function listFiles(orderId: string) {
  const db = await getDb(), o = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!o?.approvedProofId) return [];
  return db.select().from(printFiles).where(eq(printFiles.proofId, o.approvedProofId)).orderBy(asc(printFiles.rowIndex), asc(printFiles.name));
}

export async function getFile(id: string) {
  const db = await getDb();
  const f = await db.query.printFiles.findFirst({ where: eq(printFiles.id, id), with: { order: true } });
  if (!f) throw notFound("That file");
  if (f.order.approvedProofId !== f.proofId) throw new AppError(409, "This file belongs to a proof that is no longer approved");
  return f;
}
export const mimeFor = (k: Kind) => MIME[k];
