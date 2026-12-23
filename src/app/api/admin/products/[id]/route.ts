import { eq } from "drizzle-orm";
import { z } from "zod";
import { pricingSchema, productConfigSchema } from "@/engine/types";
import { getDb, schema } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { body, route } from "@/server/http";

export const PATCH = route<{ id: string }>("admin", async ({ req, params }) => {
  const input = await body(req, z.object({ name: z.string().trim().min(2).max(80), summary: z.string().trim().max(200), description: z.string().trim().max(1000), active: z.boolean(), config: productConfigSchema, pricing: pricingSchema }));
  const { config: c, pricing } = input;
  for (const k of ["width", "height", "quantity"] as const) if (c[k].min > c[k].max || c[k].default < c[k].min || c[k].default > c[k].max) throw new AppError(422, `Check the ${k} limits. The default must sit between the minimum and maximum`);
  if (new Set(pricing.tiers.map((t) => t.from)).size !== pricing.tiers.length) throw new AppError(422, "Two discount tiers start at the same quantity");
  const [p] = await (await getDb()).update(schema.products).set({ ...input, updatedAt: new Date() }).where(eq(schema.products.id, params.id)).returning();
  if (!p) throw notFound("That product");
});
