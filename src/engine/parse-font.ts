import * as module from "opentype.js";
import type { Font } from "opentype.js";

// Bundlers load the ES module (named exports); plain Node loads the UMD build (default export only).
const lib = module as unknown as Record<string, unknown>;
export const parseFont = (lib.parse ?? (lib["default"] as Record<string, unknown>).parse) as (b: ArrayBuffer) => Font;
