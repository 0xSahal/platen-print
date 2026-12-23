import { overhang, safeEdges, TOLERANCE } from "./geometry";
import { paintBackground, type Piece } from "./render";
import { fillPlaceholders, layoutText, normaliseKey, placeholdersIn, type FontMap } from "./text";
import type { DesignDoc, Issue, ProductConfig, Row, TextElement, VariableData } from "./types";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

export const MONO_INK = "#111111";

export const variablesIn = (doc: DesignDoc) =>
  [...new Set(doc.elements.flatMap((e) => (e.type === "text" ? placeholdersIn(e.text).map(normaliseKey) : [])))];

/** The colour directly behind an element's centre, ignoring other elements. */
function groundAt(doc: DesignDoc, p: Piece, y: number) {
  if (doc.bandTop && y < doc.bandTop.mm) return doc.bandTop.color;
  if (doc.bandBottom && y > p.h - doc.bandBottom.mm) return doc.bandBottom.color;
  return doc.background ?? p.ground;
}

/**
 * Checks artwork the way a pre-press operator would. The designer shows these
 * live; the server runs the same function and refuses anything with an error.
 */
export function preflight(doc: DesignDoc, p: Piece, config: ProductConfig, fonts: FontMap, row?: Row): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue["level"], code: string, message: string, elementId?: string) => issues.push({ level, code, message, elementId });
  const edges = safeEdges(p.shape, p.w, p.h, p.safe);

  if (!doc.elements.length) add("error", "empty", "Add some text or a logo before continuing");
  if (!config.variable && variablesIn(doc).length) add("error", "variable", "This product does not support {{placeholders}}");

  for (const el of doc.elements) {
    const name = el.type === "text" ? `“${fillPlaceholders(el.text, row).split("\n")[0].slice(0, 24)}”` : el.type === "image" ? "Image" : "Shape";
    if (overhang(el, edges) > TOLERANCE) add("error", "outside", `${name} is outside the printable area`, el.id);
    if (p.mono && el.type !== "image" && el.color.toLowerCase() !== MONO_INK) add("error", "mono", `${name} must use the single ink colour`, el.id);

    if (el.type === "text") {
      if (!el.text.trim()) { add("error", "blank", "Empty text box", el.id); continue; }
      const font = fonts[el.font];
      if (!font) { add("error", "font", `${name} uses a font that did not load`, el.id); continue; }
      const t = layoutText(el, font, row);
      if (t.overflow) add("error", "overflow", `${name} does not fit its box at the minimum size`, el.id);
      if (t.missing.length) add("error", "glyph", `${name}: this font has no character for ${t.missing.join(" ")}`, el.id);
      if (t.pt < config.minPt - 0.01) add("error", "small", `${name} prints at ${t.pt.toFixed(1)} pt. The minimum here is ${config.minPt} pt`, el.id);
      const covered = doc.elements.slice(0, doc.elements.indexOf(el)).some((o) => o.type !== "text" && Math.abs(o.x - el.x) < o.w / 2 && Math.abs(o.y - el.y) < o.h / 2);
      if (!covered && contrast(el.color, groundAt(doc, p, el.y)) < 1.8) add("warning", "contrast", `${name} is hard to see against its background`, el.id);
    }
    if (el.type === "image") {
      const dpi = Math.min(el.pxW / (el.w / 25.4), el.pxH / (el.h / 25.4));
      if (dpi < 100) add("error", "dpi", `Image is only ${Math.round(dpi)} dpi at this size. Make it smaller or upload a larger one`, el.id);
      else if (dpi < 200) add("warning", "dpi", `Image is ${Math.round(dpi)} dpi and may look soft. 300 dpi is ideal`, el.id);
    }
  }
  if (p.mono && paintBackground(doc, p).some((b) => b.kind === "path" && b.color.toLowerCase() !== MONO_INK))
    add("error", "mono", "Backgrounds must use the single ink colour");
  return issues;
}

/** Print-readiness score shown on saved designs: 100 is ready, any error caps it at 40. */
export function readinessScore(issues: Issue[]): number {
  const errors = issues.filter((i) => i.level === "error").length, warnings = issues.length - errors;
  return errors ? Math.max(0, 40 - (errors - 1) * 10) : Math.max(60, 100 - warnings * 10);
}

export const rowsToRecords = (d: VariableData): Row[] => {
  const keys = d.columns.map(normaliseKey);
  return d.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
};

export interface MergeIssue { row: number; message: string; level: "error" | "warning" }

/** Validates every CSV row before anything is printed. Row numbers count from 1, ignoring the heading. */
export function preflightMerge(doc: DesignDoc, data: VariableData, fonts: FontMap): MergeIssue[] {
  const out: MergeIssue[] = [];
  const needed = variablesIn(doc), have = data.columns.map(normaliseKey);
  if (!data.rows.length) out.push({ row: 0, level: "error", message: "The list has no rows" });
  for (const c of have.filter((c, i) => c && have.indexOf(c) !== i)) out.push({ row: 0, level: "error", message: `Column “${c}” appears twice` });
  const absent = needed.filter((k) => !have.includes(k));
  if (absent.length) return [...out, { row: 0, level: "error", message: `The list has no column for ${absent.map((k) => `{{${k}}}`).join(", ")}` }];

  const texts = doc.elements.filter((e): e is TextElement => e.type === "text" && placeholdersIn(e.text).length > 0);
  const seen = new Map<string, number>();
  rowsToRecords(data).forEach((row, i) => {
    for (const k of needed) if (!row[k]) out.push({ row: i + 1, level: "error", message: `“${k}” is empty` });
    const key = needed.map((k) => row[k]).join("\u0001"), first = seen.get(key);
    if (first) out.push({ row: i + 1, level: "warning", message: `Same as row ${first}` }); else seen.set(key, i + 1);
    for (const el of texts) {
      const font = fonts[el.font];
      if (!font) continue;
      const t = layoutText(el, font, row);
      if (t.overflow) out.push({ row: i + 1, level: "error", message: `“${fillPlaceholders(el.text, row)}” is too long, even at ${el.minPt} pt` });
      if (t.missing.length) out.push({ row: i + 1, level: "error", message: `The font has no character for ${t.missing.join(" ")}` });
    }
  });
  return out;
}
