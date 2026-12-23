import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { body, route } from "@/server/http";
import { artworkField } from "@/server/fields";
import { selectionSchema, variableDataSchema } from "@/engine/types";
import { checkArtwork } from "@/server/services/artwork";
import { getProduct } from "@/server/services/catalogue";

export const POST = route("user", async ({ req, user }) => {
  const input = await body(req, z.object({ productId: z.string(), name: z.string().trim().min(1, "Name this design").max(80), selection: selectionSchema, artwork: artworkField, variableData: variableDataSchema.nullable() }));
  const c = await checkArtwork(user, await getProduct(input.productId), input.selection, input.artwork, input.variableData, true);
  const [d] = await (await getDb()).insert(schema.designs).values({ userId: user.id, productId: input.productId, name: input.name, selection: c.selection, artwork: c.artwork, variableData: c.variableData, score: c.score }).returning();
  return { id: d.id, score: d.score };
});
