import { and, eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import type { Paint } from "@/engine/render";
import { getDb, schema } from "../db";
import type { Upload, User } from "../db/schema";
import { AppError, notFound } from "../errors";
import { FONT_DIR } from "../fonts";
import { toMono, visiblePage, type Printable, type PrintableMap } from "../print";
import { storage } from "../storage";

const { uploads } = schema;
export const MAX_UPLOAD = 40 * 1024 * 1024;
const PREVIEW_PX = 1800;

export type Purpose = Upload["purpose"];

/** Step 1: reserve a place for the file and tell the browser where to send it. */
export async function beginUpload(user: User, input: { name: string; size: number; purpose: Purpose }) {
  if (input.size > MAX_UPLOAD) throw new AppError(413, "That file is over 40 MB. Export a smaller version and try again");
  const ext = input.name.split(".").pop()?.toLowerCase() ?? "";
  const allowed = input.purpose === "image" ? ["png", "jpg", "jpeg", "webp", "svg"] : input.purpose === "proof" ? ["png", "pdf"] : ["pdf", "svg", "ai", "png"];
  if (!allowed.includes(ext)) throw new AppError(415, `Upload one of these file types: ${allowed.map((e) => e.toUpperCase()).join(", ")}`);
  const id = crypto.randomUUID(), storageKey = `uploads/${user.id}/${id}.${ext}`;
  await (await getDb()).insert(uploads).values({ id, userId: user.id, purpose: input.purpose, name: input.name.slice(0, 200), storageKey });
  return { id, url: (await storage.uploadUrl(storageKey)) ?? `/api/uploads/${id}/content` };
}

/** Local development only: receives the bytes when there is no direct-to-storage link. */
export async function receiveUpload(user: User, id: string, data: Uint8Array) {
  if (data.length > MAX_UPLOAD) throw new AppError(413, "That file is over 40 MB");
  const u = await own(user, id);
  if (u.ready) throw new AppError(409, "This file has already been uploaded");
  await storage.put(u.storageKey, data, "application/octet-stream");
}

async function own(user: User, id: string) {
  const u = await (await getDb()).query.uploads.findFirst({ where: and(eq(uploads.id, id), eq(uploads.userId, user.id)) });
  if (!u) throw notFound("That file");
  return u;
}

/** Identifies files by content. Names and browser-supplied types are never trusted. */
function sniff(b: Buffer): "png" | "jpg" | "webp" | "pdf" | "svg" | "ps" | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "webp";
  if (b.subarray(0, 1024).includes("%PDF-")) return "pdf";
  if (b.subarray(0, 4).toString() === "%!PS") return "ps";
  if (/<svg[\s>]/i.test(b.subarray(0, 4096).toString("utf8"))) return "svg";
  return null;
}

/** Longer and thinner than this is not a printable product, and drawing it could use up the server's memory. */
const MAX_RATIO = 60;

function renderSvgFile(b: Buffer, px: number) {
  const text = b.toString("utf8");
  // Ordinary web links are harmless. Anything else may only point inside the file itself.
  if (/<!ENTITY/i.test(text) || /\bhref\s*=\s*(["'])\s*(?!data:|#|\1)/i.test(text.replace(/<(?:\w+:)?a\b[^>]*>/gi, ""))) throw new AppError(422, "This SVG links to other files. Embed its images and export it again");
  const font = { loadSystemFonts: false, fontDirs: [FONT_DIR] }, { width: w, height: h } = new Resvg(text, { font });
  if (!(w > 0 && h > 0) || Math.max(w / h, h / w) > MAX_RATIO) throw new AppError(422, "This SVG has no usable size, or is far too long and thin. Check its artboard and export it again");
  // Fit the longer side: fitting the width alone would make a tall file enormous.
  const r = new Resvg(text, { fitTo: { mode: w >= h ? "width" : "height", value: px }, font });
  return { png: Buffer.from(r.render().asPng()), w, h, hasText: /<text[\s>]/i.test(text) };
}

async function renderPdfPage(b: Buffer) {
  const { PDFiumLibrary } = await import("@hyzyla/pdfium");
  const lib = await PDFiumLibrary.init();
  try {
    const doc = await lib.loadDocument(b);
    try {
      const page = doc.getPage(0), { originalWidth: w, originalHeight: h } = page.getOriginalSize();
      const out = await page.render({ scale: Math.min(PREVIEW_PX / Math.max(w, h), 8), render: async (o) => sharp(o.data, { raw: { width: o.width, height: o.height, channels: 4 } }).png().toBuffer() });
      return { png: Buffer.from(out.data), pages: doc.getPageCount() };
    } finally { doc.destroy(); }
  } finally { lib.destroy(); }
}

/** Step 2: read the stored file, work out what it really is, and make a safe preview. */
export async function finishUpload(user: User, id: string): Promise<Upload> {
  const u = await own(user, id);
  if (u.ready) return u;
  const reject = async (status: number, message: string): Promise<never> => { await storage.remove(u.storageKey); throw new AppError(status, message); };
  const bytes = await storage.get(u.storageKey).catch(() => { throw new AppError(400, "The file did not arrive. Please try again"); });
  if (bytes.length > MAX_UPLOAD) return reject(413, "That file is over 40 MB");
  const kind = sniff(bytes), notes: string[] = [], meta: NonNullable<Upload["meta"]> = { notes };
  let preview: Buffer | null = null;

  try {
    if (kind === "png" || kind === "jpg" || kind === "webp") {
      const img = sharp(bytes, { limitInputPixels: 120_000_000 }).rotate();
      preview = await img.resize({ width: 4500, height: 4500, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    } else if (kind === "svg") {
      const s = renderSvgFile(bytes, 3000);
      preview = s.png; meta.mmW = (s.w * 25.4) / 96; meta.mmH = (s.h * 25.4) / 96;
      if (s.hasText) notes.push("Contains live text. Convert text to outlines for an exact match");
    } else if (kind === "pdf") {
      const pdf = await PDFDocument.load(bytes), box = visiblePage(pdf.getPage(0));
      meta.mmW = (box.width * 25.4) / 72; meta.mmH = (box.height * 25.4) / 72;
      const r = await renderPdfPage(bytes);
      preview = r.png; meta.pages = r.pages;
      if (r.pages > 1) notes.push(`Has ${r.pages} pages. Only the first will be printed`);
    } else if (kind === "ps" && u.purpose === "artwork") {
      notes.push("Saved without PDF compatibility, so our team will prepare the proof by hand");
    } else return reject(415, "We could not read that file. Export it again as PDF, SVG or PNG");
  } catch (e) {
    if (e instanceof AppError) return reject(e.status, e.message);
    return reject(422, "That file looks damaged or password-protected. Export it again and retry");
  }

  let previewKey: string | null = null;
  if (preview) {
    const m = await sharp(preview).metadata();
    meta.pxW = m.width; meta.pxH = m.height;
    previewKey = u.storageKey.replace(/\.\w+$/, ".preview.png");
    await storage.put(previewKey, preview, "image/png");
  }
  const [row] = await (await getDb()).update(uploads).set({ ready: true, size: bytes.length, mime: kind, previewKey, meta }).where(eq(uploads.id, id)).returning();
  return row;
}

export async function getUpload(id: string) {
  const u = await (await getDb()).query.uploads.findFirst({ where: eq(uploads.id, id) });
  if (!u?.ready) throw notFound("That file");
  return u;
}

/** Customers may only use their own files. Staff may use any. */
export async function assertUploads(user: User, ids: string[]) {
  const rows = await Promise.all(ids.map(getUpload));
  if (user.role !== "admin" && rows.some((r) => r.userId !== user.id)) throw notFound("That file");
  return rows;
}

export async function previewPng(id: string, mono: boolean): Promise<Buffer> {
  const u = await getUpload(id);
  if (!u.previewKey) throw notFound("A preview");
  const png = await storage.get(u.previewKey);
  return mono ? toMono(png) : png;
}

/** Loads whatever a paint list needs for final output. Vector PDFs stay vector unless the job is single-ink. */
export async function loadPrintables(paints: Paint[], mono: boolean): Promise<PrintableMap> {
  const ids = [...new Set(paints.flatMap((p) => (p.kind === "image" ? [p.uploadId] : [])))];
  const map: PrintableMap = new Map();
  for (const id of ids) {
    const u = await getUpload(id);
    const f: Printable = u.mime === "pdf" && !mono ? { type: "pdf", bytes: await storage.get(u.storageKey) } : { type: "png", bytes: await previewPng(id, mono) };
    map.set(id, f);
  }
  return map;
}
