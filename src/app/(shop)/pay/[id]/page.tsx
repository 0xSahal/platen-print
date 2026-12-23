import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Action } from "@/components/action";
import { Notice } from "@/components/ui";
import { formatMoney } from "@/engine/pricing";
import { requireUser } from "@/server/auth";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { getOrder, orderNo } from "@/server/services/orders";
import { paymentMode } from "@/server/services/payments";

export const metadata: Metadata = { title: "Test payment", robots: { index: false } };
/** Stands in for Stripe Checkout until a Stripe key is configured. It never asks for card details. */
export default async function Pay({ params }: PageProps<"/pay/[id]">) {
  const { id } = await params; if (!isUuid(id)) notFound();
  const o = await orNotFound(getOrder(id, await requireUser(`/pay/${id}`)));
  if (o.paidAt) redirect(`/account/orders/${id}`);
  if (paymentMode() !== "simulated" || !o.address) redirect(`/checkout/${id}`);
  return (
    <div className="wrap max-w-xl pt-10"><div className="panel grid gap-5"><h1 className="text-4xl">Test payment</h1>
      <Notice tone="warn">This is a demonstration. No card is needed and no money moves.</Notice>
      <p className="flex items-baseline justify-between border-y border-line py-4"><span>{orderNo(o)}, {o.product.name}</span><b className="font-head text-4xl">{formatMoney(o.gross, o.price.currency)}</b></p>
      <Action url={`/api/orders/${id}/simulate-payment`} go={`/account/orders/${id}?paid=1`} className="btn btn-main w-full">Pay {formatMoney(o.gross, o.price.currency)} (test)</Action>
      <Link href={`/checkout/${id}?cancelled=1`} className="btn btn-line">Cancel payment</Link></div></div>
  );
}
