import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Native / WASM packages are loaded from node_modules at runtime, never bundled.
  serverExternalPackages: ["@electric-sql/pglite", "@resvg/resvg-js", "sharp", "@hyzyla/pdfium"],
  // The print engine reads the font files from disk on the server.
  outputFileTracingIncludes: { "/**": ["./public/fonts/**", "./drizzle/**", "./node_modules/@hyzyla/pdfium/dist/**"] },
  // Local data and secrets never belong in the server bundle.
  outputFileTracingExcludes: { "/**": ["./.data/**", "./.env*", "./tests/**", "./docs/**"] },
  turbopack: {
    root: __dirname,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
