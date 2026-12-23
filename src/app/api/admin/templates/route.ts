import { z } from "zod";
import { designDocSchema, selectionSchema } from "@/engine/types";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { body, route } from "@/server/http";
import { getProduct } from "@/server/services/catalogue";

export const POST = route("admin", async ({ req }) => {
  const i = await body(req, z.object({ productId: z.string(), name: z.string().trim().min(2, "Name the template").max(80), selection: selectionSchema, doc: designDocSchema, sampleRow: z.record(z.string(), z.string()).nullable() }));
  if (i.doc.elements.some((e) => e.type === "image")) throw new AppError(422, "Templates cannot contain uploaded images, because they belong to one account");
  await getProduct(i.productId, true); // reports a missing product clearly
  const [t] = await (await getDb()).insert(schema.templates).values({ productId: i.productId, name: i.name, width: Math.round(i.selection.width), height: Math.round(i.selection.height), shape: i.selection.shape, material: i.selection.material, doc: i.doc, sampleRow: i.sampleRow, inGallery: false, sort: 900 }).returning();
  return { id: t.id };
});
