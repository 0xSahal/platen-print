import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArtworkUpload } from "@/components/artwork-upload";
import { fromQuery, toQuery } from "@/lib/selection";
import { requireUser } from "@/server/auth";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { getProduct } from "@/server/services/catalogue";
import { getOrder, orderNo } from "@/server/services/orders";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Upload artwork", robots: { index: false } };
export default async function UploadPage({ params, searchParams }: PageProps<"/upload/[id]">) {
  const [{ id }, q] = await Promise.all([params, searchParams]), orderId = typeof q.order === "string" && isUuid(q.order) ? q.order : null;
  const p = await orNotFound(getProduct(id, Boolean(orderId))), selection = fromQuery(p.config, q);
  const user = await requireUser(orderId ? `/upload/${id}?order=${orderId}` : `/upload/${id}?${toQuery(selection)}`), o = orderId ? await orNotFound(getOrder(orderId, user)) : null;
  const back = o && `${user.role === "admin" ? "/admin" : "/account"}/orders/${o.id}`;
  if (o && !["artwork", "proof", "order"].includes(o.stage)) redirect(back!);
  return <div className="wrap pt-6 sm:pt-10"><h1 className="mb-8 text-[clamp(2.4rem,5vw,4rem)]">{o ? `New file for ${orderNo(o)}` : `Your artwork, our ${p.name.toLowerCase()}`}</h1><ArtworkUpload product={{ id: p.id, name: p.name, config: p.config, pricing: p.pricing }} selection={o?.selection ?? selection} tax={await getTax()} order={o ? { id: o.id, back: back! } : undefined} /></div>;
}
