import { z } from "zod";
import { body, route } from "@/server/http";
import { artworkField } from "@/server/fields";
import { selectionSchema, variableDataSchema } from "@/engine/types";
import { createQuote } from "@/server/services/orders";

export const POST = route("user", async ({ req, user }) => {
  const input = await body(req, z.object({ productId: z.string(), selection: selectionSchema, artwork: artworkField, variableData: variableDataSchema.nullable(), reference: z.string().trim().max(80).optional() }));
  return { id: (await createQuote(user, input)).id };
});
