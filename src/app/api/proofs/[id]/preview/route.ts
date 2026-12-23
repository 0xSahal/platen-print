import { eq } from "drizzle-orm";
import { rowsToRecords } from "@/engine/preflight";
import { getDb, schema } from "@/server/db";
import { notFound } from "@/server/errors";
import { idParam, image, route } from "@/server/http";
import { proofPreview } from "@/server/services/artwork";
import { getOrder, orderNo } from "@/server/services/orders";

export const GET = route<{ id: string }>("user", async ({ req, params, user }) => {
  const p = await (await getDb()).query.proofs.findFirst({ where: eq(schema.proofs.id, idParam(params)) });
  if (!p) throw notFound("That proof");
  const o = await getOrder(p.orderId, user); // throws unless it is theirs or they are staff
  const n = Math.max(0, Number(new URL(req.url).searchParams.get("row")) || 0);
  const row = p.variableData ? rowsToRecords(p.variableData)[n] : undefined;
  if (p.variableData && !row) throw notFound("That row");
  return image(await proofPreview(o.product, o.selection, p.artwork, { row, label: `PROOF v${p.version}   ${orderNo(o)}${row ? `   ROW ${n + 1}` : ""}   NOT FOR PRINT` }));
});
