"use client";
import { useEffect, useState } from "react";
import { parseFont } from "@/engine/parse-font";
import { FONTS, type FontMap } from "@/engine/text";
import { FONT_IDS } from "@/engine/types";

let shared: Promise<FontMap> | undefined;
/** Loads the same font files the print engine uses, once per visit. */
const load = () => (shared ??= Promise.all(FONT_IDS.map(async (id) => {
  const r = await fetch(`/fonts/${FONTS[id].file}`);
  if (!r.ok) throw new Error("Font missing");
  return [id, parseFont(await r.arrayBuffer())] as const;
})).then((x) => Object.fromEntries(x) as FontMap).catch((e) => { shared = undefined; throw e; }));

export function useFonts() {
  const [fonts, setFonts] = useState<FontMap | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { let on = true; load().then((f) => on && setFonts(f), () => on && setFailed(true)); return () => { on = false; }; }, []);
  return { fonts, failed };
}
