import { layoutText } from "@/engine/text";
import { paintDoc, pieceFor, renderPaints, uploadPaint, type Paint, type Piece } from "@/engine/render";
import { place, toD } from "@/engine/geometry";
import { preflight, preflightMerge, readinessScore, rowsToRecords, variablesIn } from "@/engine/preflight";
import { designDocSchema, type Issue, type Row, type Selection, type VariableData } from "@/engine/types";
import { validateSelection } from "@/engine/pricing";
import type { Artwork, Product, User } from "../db/schema";
import { AppError } from "../errors";
import { loadFonts } from "../fonts";
import { dataUrl, rasterise } from "../print";
import { assertUploads, getUpload, previewPng } from "./uploads";

/** Turns stored artwork (designed or uploaded) into paint instructions. */
export async function paintArtwork(artwork: Artwork, piece: Piece, row?: Row): Promise<Paint[]> {
  if (artwork.kind === "design") return paintDoc(artwork.doc, piece, await loadFonts(), row);
  const id = artwork.previewUploadId ?? artwork.uploadId, u = await getUpload(id);
  if (!u.meta?.pxW || !u.meta.pxH) return [];
  return [uploadPaint(id, { w: u.meta.pxW, h: u.meta.pxH }, piece)];
}

export interface Checked { artwork: Artwork; variableData: VariableData | null; selection: Selection; issues: Issue[]; score: number }

/**
 * Server-side gate for anything that will be saved. The browser has already
 * shown the same messages; this makes sure nobody can skip them.
 * `draft` lets unfinished work be saved, but never ordered.
 */
export async function checkArtwork(user: User, product: Product, selection: Selection, artwork: Artwork, data: VariableData | null, draft = false): Promise<Checked> {
  const { config } = product, tenth = (n: number) => Math.round(n * 10) / 10;
  selection = { ...selection, width: tenth(selection.width), height: tenth(selection.height) }; // cutters work to 0.1 mm
  let variableData: VariableData | null = null;
  if (artwork.kind === "design") {
    const doc = designDocSchema.parse(artwork.doc), piece = pieceFor(config, selection), fonts = await loadFonts();
    const vars = variablesIn(doc);
    // Pixel sizes come from our own record of the upload, not from the browser.
    const images = doc.elements.filter((e) => e.type === "image");
    const rows = await assertUploads(user, images.map((e) => e.uploadId));
    images.forEach((e, i) => { e.pxW = rows[i].meta?.pxW ?? e.pxW; e.pxH = rows[i].meta?.pxH ?? e.pxH; });

    if (vars.length && data?.rows.length) { variableData = data; selection = { ...selection, quantity: data.rows.length }; }
    const sample = variableData ? rowsToRecords(variableData)[0] : undefined;
    const issues = preflight(doc, piece, config, fonts, sample);
    if (vars.length && !variableData) issues.push({ level: "error", code: "data", message: "Add your list of names or numbers before ordering" });
    if (variableData) for (const i of preflightMerge(doc, variableData, fonts)) issues.push({ level: i.level, code: "merge", message: i.row ? `Row ${i.row}: ${i.message}` : i.message });

    const errors = validateSelection(config, selection);
    if (Object.keys(errors).length && !draft) throw new AppError(422, variableData && errors.quantity ? `Your list has ${variableData.rows.length} rows. ${errors.quantity}` : Object.values(errors)[0], errors);
    const bad = issues.filter((i) => i.level === "error");
    if (bad.length && !draft) throw new AppError(422, `${bad[0].message}${bad.length > 1 ? ` (and ${bad.length - 1} more)` : ""}`);
    return { artwork: { kind: "design", doc }, variableData, selection, issues, score: readinessScore(issues) };
  }

  const [u] = await assertUploads(user, [artwork.uploadId, ...(artwork.previewUploadId ? [artwork.previewUploadId] : [])]);
  if (u.purpose !== "artwork") throw new AppError(422, "Upload a finished artwork file");
  const errors = validateSelection(config, selection);
  if (Object.keys(errors).length) throw new AppError(422, Object.values(errors)[0], errors);
  const issues = uploadIssues(u.meta, selection, config.bleed);
  return { artwork, variableData: null, selection, issues, score: readinessScore(issues) };
}

export function uploadIssues(meta: { pxW?: number; pxH?: number; mmW?: number; mmH?: number; notes?: string[] } | null, s: Selection, bleed: number): Issue[] {
  const issues: Issue[] = (meta?.notes ?? []).map((message) => ({ level: "warning", code: "note", message }));
  if (!meta?.pxW || !meta.pxH) return issues;
  const ratio = meta.pxW / meta.pxH, full = (s.width + 2 * bleed) / (s.height + 2 * bleed), trim = s.width / s.height;
  if (Math.abs(ratio / full - 1) > 0.02) issues.push({ level: "warning", code: "ratio", message: Math.abs(ratio / trim - 1) > 0.02 ? "The file is a different shape from your size, so it will be fitted inside" : `No bleed found. Add ${bleed} mm on every side if colour runs to the edge` });
  if (!meta.mmW) {
    const dpi = Math.round(meta.pxW / (s.width / 25.4));
    if (dpi < 200) issues.push({ level: "warning", code: "dpi", message: `The image is about ${dpi} dpi at this size and may look soft` });
  }
  return issues;
}

/** Low-resolution, stamped picture of a proof. This is the only artwork output customers can fetch. */
export async function proofPreview(product: Product, selection: Selection, artwork: Artwork, o: { row?: Row; label?: string; width?: number }): Promise<Buffer> {
  const piece = pieceFor(product.config, selection), paints = await paintArtwork(artwork, piece, o.row);
  const hrefs = new Map<string, string>();
  for (const p of paints) if (p.kind === "image" && !hrefs.has(p.uploadId)) hrefs.set(p.uploadId, dataUrl(await previewPng(p.uploadId, piece.mono)));
  let svg = renderPaints(paints, piece, { mode: "proof", hrefFor: (id) => hrefs.get(id) });
  if (o.label) svg = await stamp(svg, piece, o.label);
  return rasterise(svg, o.width ?? 1100, undefined, "#ffffff");
}

/** Adds a caption strip so a screenshot of a proof always says which version it is. */
async function stamp(svg: string, p: Piece, label: string) {
  const font = (await loadFonts()).barlow!, pad = Math.max(p.w, p.h) * 0.03, W = p.w + 2 * pad, strip = W * 0.055;
  const t = layoutText({ id: "s", type: "text", text: label, font: "barlow", color: "#3c4248", align: "center", maxPt: (strip * 0.6) / 0.3528, minPt: 3, tracking: 10, minTracking: 0, fit: true, x: 0, y: 0, w: W * 0.94, h: strip, rotation: 0 }, font);
  const y = p.h + pad, d = toD(place(t.cmds, { x: p.w / 2, y: y + strip / 2, rotation: 0 }));
  return svg.replace(/viewBox="[^"]+"/, `viewBox="${-pad} ${-pad} ${W} ${p.h + 2 * pad + strip}"`).replace("</svg>", `<rect x="${-pad}" y="${y}" width="${W}" height="${strip}" fill="#e3e6e8"/><path d="${d}" fill="#3c4248"/></svg>`);
}
