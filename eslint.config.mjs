import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([...nextVitals, ...nextTs, { rules: {
    // Print art is generated SVG and signed-in previews, which the image optimiser cannot help with.
    "@next/next/no-img-element": "off",
    // Full page loads are deliberate after an order or design is saved: they drop every cached page.
    "@next/next/no-location-assign-relative-destination": "off",
  } }, globalIgnores([".next/**", ".data/**", "next-env.d.ts"])]);
