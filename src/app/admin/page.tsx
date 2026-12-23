import Link from "next/link";
import { JobArt } from "@/components/job";
import { dateFmt, Tag } from "@/components/ui";
import { STAGE_INFO, STAGES } from "@/engine/pipeline";
import { orderNo, searchJobs } from "@/server/services/orders";

/** The pipeline as a board: what is where, and what needs a person. */
export default async function Board() {
  const cols = await Promise.all(STAGES.map(async (stage) => ({ stage, ...(await searchJobs({ stage })) }))), toCheck = cols.find((c) => c.stage === "artwork")!.total, ready = cols.find((c) => c.stage === "production")!.rows.filter((r) => r.order.filesReadyAt).length;
  return (
    <><h1 className="text-4xl">Pipeline</h1><p className="mb-6 mt-2 text-lg">{toCheck ? <><Link className="link" href="/admin/orders?stage=artwork">{toCheck} {toCheck === 1 ? "job needs" : "jobs need"} artwork from you</Link>. </> : "No artwork is waiting on you. "}{ready ? <><Link className="link" href="/admin/orders?stage=production">{ready} {ready === 1 ? "job is" : "jobs are"} ready to print</Link>.</> : "Nothing is ready to print yet."}</p>
      <div className="grid auto-cols-[minmax(12rem,1fr)] lg:auto-cols-[minmax(9.25rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-4">{cols.map((c) => (
        <section key={c.stage} aria-labelledby={`c-${c.stage}`} className="rounded-lg bg-well p-2.5"><h2 id={`c-${c.stage}`} className="flex items-baseline justify-between px-1.5 pb-2.5 pt-1 text-lg"><Link href={`/admin/orders?stage=${c.stage}`} className="hover:underline">{STAGE_INFO[c.stage].label}</Link><span>{c.total}</span></h2>
          <ul className="grid grid-cols-1 gap-2">{c.rows.slice(0, 6).map(({ order: o, user, product }) => <li key={o.id}><Link href={`/admin/orders/${o.id}`} className="block rounded-md bg-sheet p-2.5 hover:outline-2 hover:outline-ink"><span className="flex items-center gap-2"><JobArt id={o.id} stamp={o.updatedAt.getTime()} className="size-9" /><b className="whitespace-nowrap">{orderNo(o)}</b></span><span className="mt-2 block truncate text-sm">{user.company ?? user.name}</span><span className="block text-sm text-soft">{o.selection.quantity.toLocaleString("en-GB")} × {product.name}</span><span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-soft">{dateFmt(o.createdAt)}{c.stage === "production" && (o.filesReadyAt ? <Tag tone="ok">Print ready</Tag> : <Tag tone="warn">Making files</Tag>)}</span></Link></li>)}{!c.rows.length && <li className="px-1.5 pb-3 text-sm text-soft">Empty</li>}{c.total > 6 && <li><Link href={`/admin/orders?stage=${c.stage}`} className="link px-1.5 text-sm">See all {c.total}</Link></li>}</ul></section>))}</div></>
  );
}
