import type { Font } from "opentype.js";
import { MM_PER_PT, type Cmd, type Pt } from "./geometry";
import type { FontId, Row, TextElement } from "./types";

export const FONTS: Record<FontId, { label: string; file: string }> = {
  anton: { label: "Anton", file: "Anton-Regular.ttf" },
  bebas: { label: "Bebas Neue", file: "BebasNeue-Regular.ttf" },
  archivo: { label: "Archivo Black", file: "ArchivoBlack-Regular.ttf" },
  barlow: { label: "Barlow Condensed", file: "BarlowCondensed-SemiBold.ttf" },
  poppins: { label: "Poppins", file: "Poppins-SemiBold.ttf" },
  slab: { label: "Alfa Slab", file: "AlfaSlabOne-Regular.ttf" },
  serif: { label: "PT Serif", file: "PT_Serif-Web-Bold.ttf" },
  lobster: { label: "Lobster", file: "Lobster-Regular.ttf" },
};

export type FontMap = Partial<Record<FontId, Font>>;

const TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;

export const placeholdersIn = (text: string) => [...text.matchAll(TOKEN)].map((m) => m[1]);

/** Placeholder names match CSV headings without caring about case or spacing. */
export const normaliseKey = (k: string) => k.trim().toLowerCase().replace(/[\s_-]+/g, "_");

/**
 * Makes pasted text printable. Accents typed on a Mac arrive as letter plus accent and are joined into one character;
 * tabs and special spaces become plain spaces; invisible characters go.
 */
const tidy = (s: string) => s.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\t\u00a0\u2000-\u200a\u202f]/g, " ").replace(/[\u00ad\u200b-\u200f\u2060\ufeff\ufe0f]/g, "");

export function fillPlaceholders(text: string, row?: Row): string {
  return tidy(row ? text.replace(TOKEN, (whole, key: string) => (Object.hasOwn(row, normaliseKey(key)) ? row[normaliseKey(key)] : whole)) : text);
}

export interface TextLayout {
  /** Outlines relative to the centre of the element, before rotation. */
  cmds: Cmd[];
  pt: number; tracking: number;
  shrunk: boolean;
  /** True when the content cannot fit even at the minimum size. */
  overflow: boolean;
  missing: string[];
}

interface Measured { width: number; top: number; bottom: number }

/** Line width and ink height in em, at a given tracking. */
function measure(font: Font, lines: string[], tracking: number): Measured {
  const em = font.unitsPerEm;
  let width = 0;
  for (const line of lines) {
    const glyphs = font.stringToGlyphs(line);
    let w = 0;
    glyphs.forEach((g, i) => {
      w += (g.advanceWidth ?? 0) / em;
      if (i < glyphs.length - 1) w += font.getKerningValue(g, glyphs[i + 1]) / em + tracking / 1000;
    });
    width = Math.max(width, w);
  }
  const cap = ((font.tables.os2?.sCapHeight as number) || font.ascender * 0.75) / em;
  // Leave room for descenders only if the text has some, so numbers centre optically.
  const descends = /[gjpqy,;ÇŞçşQ]/.test(lines[lines.length - 1] ?? "");
  return { width, top: cap, bottom: descends ? 0.24 : 0 };
}

export const LINE_HEIGHT = 1.12;

/**
 * Per-placeholder fitting. Order matters: use the preferred size, then tighten
 * tracking to its floor, then reduce the size to its floor, then report overflow.
 */
export function layoutText(el: TextElement, font: Font, row?: Row): TextLayout {
  const text = fillPlaceholders(el.text, row);
  const lines = text.split("\n");
  const missing = [...new Set([...text])].filter((ch) => ch.trim() && font.charToGlyphIndex(ch) === 0);

  const blockEm = (m: Measured) => m.top + m.bottom + (lines.length - 1) * LINE_HEIGHT;
  const fits = (m: Measured, pt: number) =>
    m.width * pt * MM_PER_PT <= el.w + 0.01 && blockEm(m) * pt * MM_PER_PT <= el.h + 0.01;

  let pt = el.maxPt, tracking = el.tracking, m = measure(font, lines, tracking);
  if (el.fit && !fits(m, pt)) {
    if (m.width * pt * MM_PER_PT > el.w && el.minTracking < tracking) {
      // Width is linear in tracking, so solve for the exact value that fits.
      const longest = Math.max(...lines.map((l) => [...l].length - 1), 1);
      const needed = tracking - ((m.width - el.w / (pt * MM_PER_PT)) / longest) * 1000;
      tracking = Math.max(el.minTracking, Math.floor(needed));
      m = measure(font, lines, tracking);
    }
    if (!fits(m, pt)) {
      const byWidth = m.width ? el.w / (m.width * MM_PER_PT) : pt;
      pt = Math.max(el.minPt, Math.min(pt, byWidth, el.h / (blockEm(m) * MM_PER_PT)));
    }
  }
  const overflow = !fits(m, pt);

  const size = pt * MM_PER_PT, scale = size / font.unitsPerEm;
  const cmds: Cmd[] = [];
  let baseline = (-blockEm(m) * size) / 2 + m.top * size;
  for (const line of lines) {
    const glyphs = font.stringToGlyphs(line);
    const width = measure(font, [line], tracking).width * size;
    let x = el.align === "left" ? -el.w / 2 : el.align === "right" ? el.w / 2 - width : -width / 2;
    glyphs.forEach((g, i) => {
      for (const c of g.getPath(x, baseline, size).commands) {
        if (c.type === "Z") cmds.push({ c: "Z", p: [] });
        else if (c.type === "Q") cmds.push({ c: "Q", p: [[c.x1, c.y1], [c.x, c.y]] });
        else if (c.type === "C") cmds.push({ c: "C", p: [[c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]] });
        else cmds.push({ c: c.type, p: [[c.x, c.y] as Pt] });
      }
      x += (g.advanceWidth ?? 0) * scale + (tracking / 1000) * size;
      if (i < glyphs.length - 1) x += font.getKerningValue(g, glyphs[i + 1]) * scale;
    });
    baseline += LINE_HEIGHT * size;
  }
  return { cmds, pt, tracking, shrunk: pt < el.maxPt || tracking < el.tracking, overflow, missing };
}
