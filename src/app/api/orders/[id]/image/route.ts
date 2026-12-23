import { rowsToRecords } from "@/engine/preflight";
import { idParam, image, route } from "@/server/http";
import { proofPreview } from "@/server/services/artwork";
import { getOrder } from "@/server/services/orders";

/** Small picture of the job for lists. */
export const GET = route<{ id: string }>("user", async ({ params, user }) => {
  const o = await getOrder(idParam(params), user), latest = o.proofs[0] ?? o;
  return image(await proofPreview(o.product, o.selection, latest.artwork, { width: 360, row: latest.variableData ? rowsToRecords(latest.variableData)[0] : undefined }));
});
