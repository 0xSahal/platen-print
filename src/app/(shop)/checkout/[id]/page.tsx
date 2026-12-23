import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/checkout-form";
import { JobArt, Spec } from "@/components/job";
import { requireUser } from "@/server/auth";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { getOrder } from "@/server/services/orders";
import { paymentMode } from "@/server/services/payments";
import { getTax } from "@/server/services/settings";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default async function Checkout({ params, searchParams }: PageProps<"/checkout/[id]">) {
  const { id } = await params; if (!isUuid(id)) notFound();
  const user = await requireUser(`/checkout/${id}`), o = await orNotFound(getOrder(id, user));
  if (o.userId !== user.id) redirect(`/admin/orders/${id}`);
  if (o.paidAt) redirect(`/account/orders/${id}`);
  const p = o.product, edit = o.artwork.kind === "design" ? null : `/upload/${p.id}`;
  return (
    <div className="wrap pt-6 sm:pt-10"><h1 className="mb-8 text-[clamp(2.4rem,5vw,4rem)]">Checkout</h1>
      <div className="panel mb-8 grid items-center gap-6 sm:grid-cols-[14rem_1fr]"><JobArt id={o.id} stamp={o.updatedAt.getTime()} className="h-48 w-full" /><div><Spec product={p} s={o.selection} />{edit && <Link href={edit} className="link mt-3 inline-block">Use a different file</Link>}</div></div>
      <CheckoutForm order={{ id: o.id, selection: o.selection, reference: o.reference, list: Boolean(o.variableData) }} product={{ id: p.id, name: p.name, config: p.config, pricing: p.pricing }} tax={await getTax()} address={o.address ?? user.address} cancelled={(await searchParams).cancelled === "1"} payLabel={paymentMode() === "simulated" ? "Continue to test payment" : "Pay securely with Stripe"} testCard={paymentMode() === "stripe-test"} />
    </div>
  );
}
