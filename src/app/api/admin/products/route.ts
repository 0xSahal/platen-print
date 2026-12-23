import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { body, route } from "@/server/http";
import { getProduct } from "@/server/services/catalogue";

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** New products and divisions are rows, not code: copy the closest product, then edit its rules. */
export const POST = route("admin", async ({ req }) => {
  const input = await body(req, z.object({ name: z.string().trim().min(2, "Name the product").max(80), copyFrom: z.string(), division: z.string(), newDivision: z.string().trim().max(60).optional() }));
  const source = await getProduct(input.copyFrom, true), id = slug(input.name), db = await getDb();
  if (!id) throw new AppError(422, "Use letters or numbers in the name");
  await db.transaction(async (tx) => {
    let divisionId = input.division;
    if (input.newDivision) {
      divisionId = slug(input.newDivision);
      if (!divisionId) throw new AppError(422, "Use letters or numbers in the division name");
      const [d] = await tx.insert(schema.divisions).values({ id: divisionId, name: input.newDivision, summary: source.summary, sort: 99 }).onConflictDoNothing().returning();
      if (!d) throw new AppError(409, "A division with that name already exists");
    }
    if (!(await tx.query.divisions.findFirst({ where: (d, { eq }) => eq(d.id, divisionId) }))) throw new AppError(422, "Choose a division");
    const [p] = await tx.insert(schema.products).values({ id, divisionId, name: input.name, code: input.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 24) || id, summary: source.summary, description: source.description, config: source.config, pricing: source.pricing, sort: 990, active: false }).onConflictDoNothing().returning();
    if (!p) throw new AppError(409, "A product with that name already exists");
    if (source.templates.length) await tx.insert(schema.templates).values(source.templates.map((t) => ({ ...t, id: undefined, productId: id, inGallery: false })));
  });
  return { id };
});
