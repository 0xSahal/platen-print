import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Action } from "@/components/action";
import { TemplateArt } from "@/components/art";
import { ProductEditor } from "@/components/product-editor";
import { requireAdmin } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { orNotFound } from "@/server/page";
import { getProduct } from "@/server/services/catalogue";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Edit product" };
export default async function EditProduct({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params; await requireAdmin(`/admin/products/${id}`);
  const p = await orNotFound(getProduct(id, true)), templates = await (await getDb()).query.templates.findMany({ where: eq(schema.templates.productId, id), orderBy: asc(schema.templates.sort) }), { name, summary, description, active, config, pricing } = p;
  return (
    <><Link href="/admin/products" className="link">All products</Link><h1 className="mb-6 mt-3 text-4xl">{name}</h1><ProductEditor product={{ id, name, summary, description, active, config, pricing }} tax={await getTax()} />
      <section className="panel mt-6"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">Templates</h2>{active && <Link href={`/design/${id}`} className="btn btn-line btn-sm">Make a template in the designer</Link>}</div>
        {templates.length ? <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{templates.map((t) => <li key={t.id} className={t.active ? "" : "opacity-60"}><div className="rounded-md bg-stock p-3"><TemplateArt product={p} t={t} className="h-36" /></div><b className="mt-2 block">{t.name}</b><div className="mt-2 flex flex-wrap gap-2"><Action url={`/api/admin/templates/${t.id}`} method="PATCH" data={{ active: !t.active }}>{t.active ? "Hide" : "Show"}</Action><Action url={`/api/admin/templates/${t.id}`} method="PATCH" data={{ inGallery: !t.inGallery }}>{t.inGallery ? "Remove from gallery" : "Add to gallery"}</Action></div></li>)}</ul> : <p className="text-soft">No templates yet. Open the designer and choose Save as template.</p>}</section></>
  );
}
