import { and, eq } from "drizzle-orm";
import { rowsToRecords } from "@/engine/preflight";
import { getDb, schema } from "@/server/db";
import { notFound } from "@/server/errors";
import { idParam, image, route } from "@/server/http";
import { proofPreview } from "@/server/services/artwork";

export const GET = route<{ id: string }>("user", async ({ params, user }) => {
  const d = await (await getDb()).query.designs.findFirst({ where: and(eq(schema.designs.id, idParam(params)), eq(schema.designs.userId, user.id)), with: { product: true } });
  if (!d) throw notFound("That design");
  return image(await proofPreview(d.product, d.selection, d.artwork, { width: 480, row: d.variableData ? rowsToRecords(d.variableData)[0] : undefined }));
});
