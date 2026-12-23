import path from "node:path";
import { readFile } from "node:fs/promises";
import { parseFont } from "@/engine/parse-font";
import { FONTS, type FontMap } from "@/engine/text";
import { FONT_IDS } from "@/engine/types";

export const FONT_DIR = path.join(process.cwd(), "public", "fonts");
let cached: Promise<FontMap> | undefined;
export const loadFonts = () => (cached ??= Promise.all(FONT_IDS.map(async (id) => {
  const b = await readFile(path.join(FONT_DIR, FONTS[id].file));
  return [id, parseFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)] as const;
})).then((x) => Object.fromEntries(x) as FontMap));
