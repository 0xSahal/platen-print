import type { Metadata } from "next";
import Link from "next/link";
import { Action } from "@/components/action";
import { JobArt } from "@/components/job";
import { dateFmt, Empty, StageTag, Tag } from "@/components/ui";
import { formatMoney } from "@/engine/pricing";
import { STAGE_INFO } from "@/engine/pipeline";
import { requireUser } from "@/server/auth";
import { listMyOrders, orderNo } from "@/server/services/orders";

export const metadata: Metadata = { title: "Your orders" };
export default async function Account() {
  const user = await requireUser("/account"), all = await listMyOrders(user), waiting = all.filter((o) => o.stage === "proof"), complete = Boolean(user.address && user.phone);
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-5xl">Hello, {user.name.split(" ")[0]}</h1><p className="mt-3 flex flex-wrap items-center gap-2 text-soft">{user.company ?? user.email}<Tag tone="ok">Account active</Tag>{complete ? <Tag>Profile complete</Tag> : <Link href="/account/settings"><Tag tone="warn">Finish your profile</Tag></Link>}</p></div><Link href="/products" className="btn btn-main">Start a new job</Link></div>
      {waiting.length > 0 && <section aria-labelledby="w" className="mb-10 rounded-lg bg-ink p-5 text-white sm:p-6"><h2 id="w" className="text-2xl">{waiting.length === 1 ? "A proof is" : `${waiting.length} proofs are`} waiting for you</h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">{waiting.map((o) => <li key={o.id}><Link href={`/account/orders/${o.id}`} className="flex items-center gap-4 rounded-md bg-white/10 p-3 hover:bg-white/20"><JobArt id={o.id} stamp={o.updatedAt.getTime()} className="size-20" /><span><b className="block">{o.reference || o.product.name}</b><span className="text-[#dfe4e6]">{orderNo(o)}, proof v{o.proofs[0]?.version}</span><span className="mt-1 block font-bold underline underline-offset-4">Review proof</span></span></Link></li>)}</ul></section>}
      <h2 className="mb-4 text-3xl">Orders</h2>
      {!all.length ? <Empty title="No orders yet"><p>Pick a product and we will price it straight away.</p><Link href="/products" className="btn btn-main mt-5">See products</Link></Empty> : (
        <ul className="overflow-hidden rounded-lg bg-sheet">{all.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line p-4 last:border-0">
            <JobArt id={o.id} stamp={o.updatedAt.getTime()} />
            <div className="min-w-0 flex-1 basis-52"><Link href={o.stage === "quote" ? `/checkout/${o.id}` : `/account/orders/${o.id}`} className="font-bold hover:text-accent hover:underline">{o.reference || o.product.name}</Link><p className="text-[0.95rem] text-soft">{orderNo(o)}, {dateFmt(o.createdAt)}. {o.selection.quantity.toLocaleString("en-GB")} × {o.product.name}</p></div>
            <div className="basis-44"><StageTag stage={o.stage} /><p className="mt-1 text-sm text-soft">{STAGE_INFO[o.stage].customer}</p></div>
            <b className="w-24 sm:text-right">{formatMoney(o.gross, o.price.currency)}</b>
            <div className="flex gap-2 sm:w-52 sm:justify-end">{o.stage === "quote" ? <><Link href={`/checkout/${o.id}`} className="btn btn-main btn-sm">Pay</Link><Action url={`/api/orders/${o.id}`} method="DELETE" confirm={{ title: "Delete this quote?", body: "The saved configuration will be removed. You can always price it again.", yes: "Delete quote" }}>Delete</Action></> : <>{o.approvedProofId && <Action url={`/api/orders/${o.id}/reorder`} go="/checkout/{id}">Reorder</Action>}{o.invoice && <a href={`/api/orders/${o.id}/invoice`} className="btn btn-line btn-sm">Invoice</a>}</>}</div>
          </li>))}</ul>)}
    </>
  );
}
