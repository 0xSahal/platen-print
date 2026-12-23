import { clampBox, ellipsePath, outline, place, rectPath, safeEdges, toD, type Cmd } from "./geometry";
import { layoutText, type FontMap } from "./text";
import type { DesignDoc, DesignElement, ProductConfig, Row, Selection, ShapeId } from "./types";

/** The physical piece a design sits on. */
export interface Piece { shape: ShapeId; w: number; h: number; bleed: number; safe: number; holes: ProductConfig["holes"]; mono: boolean; ground: string }

export function pieceFor(config: ProductConfig, s: Pick<Selection, "shape" | "width" | "height" | "material">): Piece {
  return {
    shape: s.shape, w: s.width, h: s.height, bleed: config.bleed, safe: config.safe, holes: config.holes,
    mono: config.colour === "mono",
    ground: config.materials.find((m) => m.id === s.material)?.swatch ?? "#ffffff",
  };
}

/** One paint instruction. Both the SVG and the PDF writer consume this list, which is why proof and print match. */
export type Paint =
  | { kind: "path"; cmds: Cmd[]; color: string; elementId?: string }
  | { kind: "image"; uploadId: string; x: number; y: number; w: number; h: number; rotation: number; elementId: string };

export function paintElement(el: DesignElement, fonts: FontMap, row?: Row): Paint[] {
  if (el.type === "image") return [{ kind: "image", uploadId: el.uploadId, x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation, elementId: el.id }];
  if (el.type === "shape") {
    const cmds = el.shape === "rect" ? rectPath(-el.w / 2, -el.h / 2, el.w, el.h) : ellipsePath(0, 0, el.w / 2, el.h / 2);
    return [{ kind: "path", cmds: place(cmds, el), color: el.color, elementId: el.id }];
  }
  const font = fonts[el.font];
  if (!font) return [];
  return [{ kind: "path", cmds: place(layoutText(el, font, row).cmds, el), color: el.color, elementId: el.id }];
}

/** Background layers extended to the bleed edge. */
export function paintBackground(doc: DesignDoc, p: Piece): Paint[] {
  const b = p.bleed, out: Paint[] = [], full = p.w + 2 * b;
  if (doc.background) out.push({ kind: "path", cmds: rectPath(-b, -b, full, p.h + 2 * b), color: doc.background });
  if (doc.bandTop?.mm) out.push({ kind: "path", cmds: rectPath(-b, -b, full, Math.min(doc.bandTop.mm, p.h) + b), color: doc.bandTop.color });
  if (doc.bandBottom?.mm) { const mm = Math.min(doc.bandBottom.mm, p.h); out.push({ kind: "path", cmds: rectPath(-b, p.h - mm, full, mm + b), color: doc.bandBottom.color }); }
  return out;
}

export const paintDoc = (doc: DesignDoc, p: Piece, fonts: FontMap, row?: Row): Paint[] => [
  ...paintBackground(doc, p),
  ...doc.elements.flatMap((el) => paintElement(el, fonts, row)),
];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function paintToSvg(paint: Paint, hrefFor: (uploadId: string) => string | undefined): string {
  if (paint.kind === "path") return `<path d="${toD(paint.cmds)}" fill="${esc(paint.color)}"/>`;
  const href = hrefFor(paint.uploadId);
  if (!href) return "";
  return `<image href="${esc(href)}" x="${-paint.w / 2}" y="${-paint.h / 2}" width="${paint.w}" height="${paint.h}" preserveAspectRatio="none" transform="translate(${paint.x} ${paint.y}) rotate(${paint.rotation})"/>`;
}

export const holePaths = (p: Piece) => p.holes.map((h) => ellipsePath(h.x * p.w, h.y * p.h, h.d / 2, h.d / 2));

export interface SvgOptions {
  /** "print" keeps the bleed and nothing else; "proof" trims to shape and shows the material. */
  mode: "proof" | "print";
  row?: Row;
  hrefFor?: (uploadId: string) => string | undefined;
  idPrefix?: string;
}

/**
 * Where a finished file lands on the piece. A file whose proportions match the
 * size with bleed fills the bleed; anything else is fitted inside the trim.
 */
export function uploadPaint(uploadId: string, size: { w: number; h: number }, p: Piece): Paint {
  const fw = p.w + 2 * p.bleed, fh = p.h + 2 * p.bleed, ratio = size.w / size.h;
  const near = (a: number) => Math.abs(ratio / a - 1);
  const full = near(fw / fh) <= near(p.w / p.h) ? near(fw / fh) < 0.02 : false;
  const [bw, bh] = full ? [fw, fh] : [p.w, p.h];
  const k = full ? 0 : Math.min(bw / size.w, bh / size.h);
  return { kind: "image", uploadId, x: p.w / 2, y: p.h / 2, w: full ? fw : size.w * k, h: full ? fh : size.h * k, rotation: 0, elementId: "upload" };
}

export const renderSvg = (doc: DesignDoc, p: Piece, fonts: FontMap, o: SvgOptions) => renderPaints(paintDoc(doc, p, fonts, o.row), p, o);

export function renderPaints(paints: Paint[], p: Piece, o: Omit<SvgOptions, "row">): string {
  const art = paints.map((x) => paintToSvg(x, o.hrefFor ?? (() => undefined))).join("");
  if (o.mode === "print") {
    const b = p.bleed;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${p.w + 2 * b} ${p.h + 2 * b}">${art}</svg>`;
  }
  const d = toD(outline(p.shape, p.w, p.h)), clip = `${o.idPrefix ?? "p"}-clip`, pad = Math.max(p.w, p.h) * 0.03;
  const holes = holePaths(p).map((h) => `<path d="${toD(h)}" fill="#ffffff" stroke="#8b9096" stroke-width="0.4"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${p.w + 2 * pad} ${p.h + 2 * pad}"><defs><clipPath id="${clip}"><path d="${d}"/></clipPath></defs>` +
    `<path d="${d}" fill="${esc(p.ground)}"/><g clip-path="url(#${clip})">${art}</g>${holes}<path d="${d}" fill="none" stroke="#1b1f23" stroke-opacity=".28" stroke-width="${Math.max(p.w, p.h) * 0.003}"/></svg>`;
}

/** Adapts a design to another size: positions follow the new proportions, elements keep their own. */
export function fitDoc(doc: DesignDoc, from: { w: number; h: number }, piece: Piece): DesignDoc {
  const kx = piece.w / from.w, ky = piece.h / from.h, k = Math.min(kx, ky);
  const edges = safeEdges(piece.shape, piece.w, piece.h, piece.safe), centre: [number, number] = [piece.w / 2, piece.h / 2];
  const band = (b: DesignDoc["bandTop"]) => b && { ...b, mm: +(b.mm * ky).toFixed(2) };
  return {
    ...doc, bandTop: band(doc.bandTop), bandBottom: band(doc.bandBottom),
    elements: doc.elements.map((el) => {
      const next = { ...el, x: el.x * kx, y: el.y * ky, w: el.w * k, h: el.h * k };
      if (next.type === "text") { next.maxPt = Math.max(3, next.maxPt * k); next.minPt = Math.min(next.minPt, next.maxPt); }
      return clampBox(next, edges, centre);
    }),
  };
}
