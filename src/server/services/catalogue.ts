import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { notFound } from "../errors";

const { products, divisions, templates } = schema;

export async function listDivisions() {
  return (await getDb()).query.divisions.findMany({
    where: eq(divisions.active, true), orderBy: asc(divisions.sort),
    with: { products: { where: eq(products.active, true), orderBy: asc(products.sort) } },
  });
}
export const listProducts = async () => (await getDb()).query.products.findMany({ where: eq(products.active, true), orderBy: asc(products.sort), with: { division: true } });

export async function getProduct(id: string, includeInactive = false) {
  const p = await (await getDb()).query.products.findFirst({ where: eq(products.id, id), with: { division: true, templates: { where: eq(templates.active, true), orderBy: asc(templates.sort) } } });
  if (!p || (!p.active && !includeInactive)) throw notFound("That product");
  return p;
}
export const galleryItems = async () => (await getDb()).query.templates.findMany({
  where: and(eq(templates.active, true), eq(templates.inGallery, true)), orderBy: asc(templates.sort), with: { product: { with: { division: true } } },
});
