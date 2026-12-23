import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Designer, type DesignerProps } from "@/components/designer/designer";
import { fitDoc, pieceFor } from "@/engine/render";
import type { DesignDoc, ShapeId } from "@/engine/types";
import { fromQuery } from "@/lib/selection";
import { getUser, requireUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { getProduct } from "@/server/services/catalogue";
import { getOrder, orderNo } from "@/server/services/orders";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Designer", robots: { index: false } };
const blank: DesignDoc = { v: 1, background: null, bandTop: null, bandBottom: null, elements: [] };
const uuid = (v: unknown) => (typeof v === "string" && isUuid(v) ? v : null);

export default async function DesignPage({ params, searchParams }: PageProps<"/design/[id]">) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const orderId = uuid(q.order), designId = uuid(q.design), templateId = uuid(q.template);
  const [product, tax, user] = await Promise.all([orNotFound(getProduct(id, Boolean(orderId))), getTax(), getUser()]);
  let selection = fromQuery(product.config, q), doc = blank, data: DesignerProps["initial"]["data"] = null, name: string | undefined, sampleRow: Record<string, string> | null = null, order: DesignerProps["order"], editing: string | undefined;

  if (orderId) {
    const me = await requireUser(`/design/${id}?order=${orderId}`), o = await orNotFound(getOrder(orderId, me)), latest = o.proofs[0]?.artwork ?? o.artwork;
    const back = me.role === "admin" ? `/admin/orders/${o.id}` : `/account/orders/${o.id}`;
    if (o.productId !== id || latest.kind !== "design") notFound();
    if (!["artwork", "proof", "order"].includes(o.stage)) redirect(back);
    selection = o.selection; doc = latest.doc; data = (o.proofs[0] ?? o).variableData; order = { id: o.id, number: orderNo(o), nextVersion: (o.proofs[0]?.version ?? 0) + 1, back };
  } else if (designId) {
    const me = await requireUser(`/design/${id}?design=${designId}`);
    const d = await (await getDb()).query.designs.findFirst({ where: and(eq(schema.designs.id, designId), eq(schema.designs.userId, me.id)) });
    if (!d || d.productId !== id || d.artwork.kind !== "design") notFound();
    selection = d.selection; doc = d.artwork.doc; data = d.variableData; name = d.name; editing = d.id;
  } else if (templateId) {
    const t = product.templates.find((x) => x.id === templateId);
    if (t) {
      if (!q.w) selection = { ...selection, shape: t.shape as ShapeId, width: t.width, height: t.height, material: t.material ?? selection.material };
      doc = fitDoc(t.doc, { w: t.width, h: t.height }, pieceFor(product.config, selection)); sampleRow = t.sampleRow;
    }
  }
  return <Designer product={{ id: product.id, name: product.name, config: product.config, pricing: product.pricing }} tax={tax} signedIn={Boolean(user)} isAdmin={user?.role === "admin"} restoreDraft={q.draft === "1"} designId={editing} order={order}
    templates={product.templates.map((t) => ({ id: t.id, name: t.name, width: t.width, height: t.height, shape: t.shape, material: t.material, doc: t.doc, sampleRow: t.sampleRow, art: `/art/${t.id}?v=${product.updatedAt.getTime().toString(36)}` }))}
    initial={{ selection, doc, data, name, sampleRow }} />;
}
