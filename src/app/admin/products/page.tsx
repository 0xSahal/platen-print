import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { NewProduct } from "@/components/product-editor";
import { Tag } from "@/components/ui";
import { calculatePrice, defaultSelection, formatMoney } from "@/engine/pricing";
import { requireAdmin } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Products" };
export default async function Products() {
  await requireAdmin("/admin/products");
  const db = await getDb(), [list, divisions, tax] = await Promise.all([db.query.products.findMany({ orderBy: asc(schema.products.sort), with: { division: true, templates: { columns: { id: true } } } }), db.query.divisions.findMany({ orderBy: asc(schema.divisions.sort) }), getTax()]);
  return (
    <><h1 className="mb-6 text-4xl">Products</h1><div className="mb-8 overflow-x-auto rounded-lg bg-sheet"><table className="table"><caption className="sr-only">Products</caption><thead><tr><th>Product</th><th>Division</th><th>Sizes</th><th>Templates</th><th>Typical order</th><th>Shop</th></tr></thead><tbody>{list.map((p) => { const s = defaultSelection(p.config); return <tr key={p.id}><td><Link href={`/admin/products/${p.id}`} className="link">{p.name}</Link></td><td>{p.division.name}</td><td className="whitespace-nowrap">{p.config.width.min} × {p.config.height.min} to {p.config.width.max} × {p.config.height.max} mm</td><td>{p.templates.length}</td><td className="whitespace-nowrap">{s.quantity} for {formatMoney(calculatePrice(p.config, p.pricing, s, tax).gross, tax.currency)}</td><td>{p.active ? <Tag tone="ok">Visible</Tag> : <Tag>Hidden</Tag>}</td></tr>; })}</tbody></table></div>
      <NewProduct products={list.map(({ id, name }) => ({ id, name }))} divisions={divisions.map(({ id, name }) => ({ id, name }))} /></>
  );
}
