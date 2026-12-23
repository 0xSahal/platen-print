import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { notFound } from "@/server/errors";
import { body, idParam, route } from "@/server/http";

export const PATCH = route<{ id: string }>("admin", async ({ req, params }) => {
  const patch = await body(req, z.object({ active: z.boolean().optional(), inGallery: z.boolean().optional() }).refine((p) => Object.keys(p).length, "Nothing to change"));
  const [t] = await (await getDb()).update(schema.templates).set(patch).where(eq(schema.templates.id, idParam(params))).returning();
  if (!t) throw notFound("That template");
});
