/** The part of opentype.js that the print engine uses. */
declare module "opentype.js" {
  export type PathCommand =
    | { type: "M" | "L"; x: number; y: number }
    | { type: "Q"; x1: number; y1: number; x: number; y: number }
    | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { type: "Z" };
  export interface Glyph { advanceWidth?: number; getPath(x: number, y: number, size: number): { commands: PathCommand[] } }
  export interface Font {
    unitsPerEm: number; ascender: number; descender: number;
    tables: { os2?: Record<string, unknown> };
    stringToGlyphs(s: string): Glyph[];
    charToGlyphIndex(c: string): number;
    getKerningValue(a: Glyph, b: Glyph): number;
  }
  export function parse(buffer: ArrayBuffer): Font;
}
