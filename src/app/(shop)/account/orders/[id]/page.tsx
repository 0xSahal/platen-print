import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Action } from "@/components/action";
import { PriceLines } from "@/components/configurator";
import { Pipeline, ProofLog, Spec } from "@/components/job";
import { ProofReview } from "@/components/proof-review";
import { Notice, StageTag } from "@/components/ui";
import { formatMoney } from "@/engine/pricing";
import { STAGE_INFO } from "@/engine/pipeline";
import { proofView } from "@/lib/proof-view";
import { requireUser } from "@/server/auth";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { getOrder, orderNo } from "@/server/services/orders";

export const metadata: Metadata = { title: "Order" };
export default async function OrderPage({ params, searchParams }: PageProps<"/account/orders/[id]">) {
  const { id } = await params; if (!isUuid(id)) notFound();
  const user = await requireUser(`/account/orders/${id}`), o = await orNotFound(getOrder(id, user));
  if (o.userId !== user.id) redirect(`/admin/orders/${id}`);
  if (!o.paidAt) redirect(`/checkout/${id}`);
  const open = ["order", "artwork", "proof"].includes(o.stage), latest = o.proofs[0], kind = (latest?.artwork ?? o.artwork).kind, edit = open ? `/${kind === "design" ? "design" : "upload"}/${o.productId}?order=${o.id}` : undefined;
  return (
    <>
      <Link href="/account" className="link">All orders</Link>
      <div className="mb-6 mt-4 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-4xl sm:text-5xl">{o.reference || o.product.name}</h1><p className="mt-3 flex flex-wrap items-center gap-2 text-soft">{orderNo(o)}<StageTag stage={o.stage} />{STAGE_INFO[o.stage].customer}</p></div><div className="flex flex-wrap gap-2">{o.invoice && <a href={`/api/orders/${o.id}/invoice`} className="btn btn-line">Download invoice</a>}{o.approvedProofId && <Action url={`/api/orders/${o.id}/reorder`} go="/checkout/{id}" className="btn btn-main">Reorder</Action>}</div></div>
      <Pipeline stage={o.stage} />
      {(await searchParams).paid === "1" && <div className="mt-6"><Notice tone="ok" role="status">Payment received. {o.stage === "proof" ? "Your proof is ready below. Approve it to start production." : o.reorderOf ? "You approved this artwork before, so it has gone straight to production." : o.stage === "artwork" ? "We will check your file and send a proof." : ""}</Notice></div>}
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1.6fr_1fr]">
        <section className="panel" aria-labelledby="p"><h2 id="p" className="mb-4 text-2xl">Proof</h2>{latest ? <ProofReview key={latest.id} proofs={o.proofs.map(proofView)} canDecide editHref={edit} /> : <p>Our team is checking your file. We will email you when the proof is ready.</p>}{o.stage === "artwork" && edit && <div className="mt-4 grid gap-3"><p>{latest ? "Your notes are with our team. They will send a new version, or you can make the change yourself." : "Spotted a problem? You can send a new file."}</p><Link href={edit} className="btn btn-line w-fit">{kind === "design" ? "Edit it myself" : "Send a new file"}</Link></div>}</section>
        <div className="grid gap-6">
          <section className="panel"><h2 className="mb-2 text-2xl">Job details</h2><Spec product={o.product} s={o.selection} /></section>
          <section className="panel"><h2 className="mb-2 text-2xl">Paid {formatMoney(o.gross, o.price.currency)}</h2><PriceLines p={o.price} />{o.address && <address className="mt-4 border-t border-line pt-4 not-italic text-soft">{[o.address.name, o.address.line1, o.address.line2, o.address.city, o.address.postcode, o.address.country].filter(Boolean).join(", ")}</address>}</section>
          <section className="panel"><h2 className="mb-3 text-2xl">Approval record</h2><ProofLog events={o.proofEvents} /></section>
        </div>
      </div>
    </>
  );
}
