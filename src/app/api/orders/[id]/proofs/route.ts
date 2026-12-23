import { z } from "zod";
import { AppError } from "@/server/errors";
import { body, idParam, route } from "@/server/http";
import { artworkField } from "@/server/fields";
import { variableDataSchema } from "@/engine/types";
import { issueProof } from "@/server/services/orders";

/** Creates the next proof version, from the customer's own edit or from staff. */
export const POST = route<{ id: string }>("user", async ({ req, params, user, ip }) => {
  const input = await body(req, z.object({ artwork: artworkField.optional(), variableData: variableDataSchema.nullable().optional(), message: z.string().trim().max(1000).optional() }));
  if (!input.artwork && user.role !== "admin") throw new AppError(422, "Change the artwork first");
  const p = await issueProof(idParam(params), { user, ip }, input);
  return { id: p.id, version: p.version };
});
