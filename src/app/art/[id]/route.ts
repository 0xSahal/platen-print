import { eq } from "drizzle-orm";
import { pieceFor, renderSvg } from "@/engine/render";
import type { ShapeId } from "@/engine/types";
import { getDb, schema } from "@/server/db";
import { notFound } from "@/server/errors";
import { loadFonts } from "@/server/fonts";
import { idParam, route } from "@/server/http";

/** Public picture of a template. Templates never contain customer uploads. */
export const GET = route<{ id: string }>("public", async ({ params }) => {
  const t = await (await getDb()).query.templates.findFirst({ where: eq(schema.templates.id, idParam(params)), with: { product: true } });
  if (!t) throw notFound("That design");
  const piece = pieceFor(t.product.config, { shape: t.shape as ShapeId, width: t.width, height: t.height, material: t.material ?? t.product.config.materials[0].id });
  return new Response(renderSvg(t.doc, piece, await loadFonts(), { mode: "proof", row: t.sampleRow ?? undefined }), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
});
