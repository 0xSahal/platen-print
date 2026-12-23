import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { notFound } from "@/server/errors";
import { body, idParam, route } from "@/server/http";
import { artworkField } from "@/server/fields";
import { selectionSchema, variableDataSchema } from "@/engine/types";
import { checkArtwork } from "@/server/services/artwork";
import { getProduct } from "@/server/services/catalogue";

const mine = (id: string, userId: string) => and(eq(schema.designs.id, id), eq(schema.designs.userId, userId));

export const PUT = route<{ id: string }>("user", async ({ req, params, user }) => {
  const db = await getDb(), where = mine(idParam(params), user.id), d = await db.query.designs.findFirst({ where });
  if (!d) throw notFound("That design");
  const input = await body(req, z.object({ name: z.string().trim().min(1).max(80), selection: selectionSchema, artwork: artworkField, variableData: variableDataSchema.nullable() }));
  const c = await checkArtwork(user, await getProduct(d.productId), input.selection, input.artwork, input.variableData, true);
  // Editing an approved design turns it back into a draft: the approval belonged to the old artwork.
  await db.update(schema.designs).set({ name: input.name, selection: c.selection, artwork: c.artwork, variableData: c.variableData, score: c.score, approvedOrderId: null, updatedAt: new Date() }).where(where);
  return { id: d.id, score: c.score };
});

export const DELETE = route<{ id: string }>("user", async ({ params, user }) => {
  const [d] = await (await getDb()).delete(schema.designs).where(mine(idParam(params), user.id)).returning();
  if (!d) throw notFound("That design");
});
