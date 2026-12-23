import type { Metadata } from "next";
import Link from "next/link";
import { JobArt } from "@/components/job";
import { dateFmt, Empty, StageTag, Tag } from "@/components/ui";
import { formatMoney } from "@/engine/pricing";
import { STAGE_INFO, STAGES } from "@/engine/pipeline";
import { listDivisions } from "@/server/services/catalogue";
import { orderNo, searchJobs } from "@/server/services/orders";

export const metadata: Metadata = { title: "Jobs" };
export default async function Jobs({ searchParams }: PageProps<"/admin/orders">) {
  const raw = await searchParams, v = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).replaceAll("\0", "") : ""), f = { q: v("q"), stage: v("stage"), product: v("product"), from: v("from"), to: v("to"), archived: v("archived") === "1", page: Number(v("page")) || 1 };
  const [res, divisions] = await Promise.all([searchJobs(f), listDivisions()]);
  const link = (page: number) => `/admin/orders?${new URLSearchParams({ ...Object.fromEntries(Object.entries({ q: f.q, stage: f.stage, product: f.product, from: f.from, to: f.to, archived: f.archived ? "1" : "" }).filter(([, x]) => x)), page: String(page) })}`;
  return (
    <><h1 className="mb-6 text-4xl">Jobs</h1>
      <form className="mb-6 grid items-end gap-3 rounded-lg bg-sheet p-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1.3fr_1fr_1fr_auto]">
        <label><span className="label">Search</span><input name="q" type="search" defaultValue={f.q} placeholder="Job number, customer or reference" className="field" /></label>
        <label><span className="label">Status</span><select name="stage" defaultValue={f.stage} className="field"><option value="">Any</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_INFO[s].label}</option>)}</select></label>
        <label><span className="label">Product type</span><select name="product" defaultValue={f.product} className="field"><option value="">Any</option>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label><span className="label">From</span><input name="from" type="date" defaultValue={f.from} className="field" /></label><label><span className="label">To</span><input name="to" type="date" defaultValue={f.to} className="field" /></label>
        <button className="btn btn-main">Search</button>
        <label className="flex items-center gap-2 font-bold sm:col-span-full"><input type="checkbox" name="archived" value="1" defaultChecked={f.archived} className="size-5 accent-accent" />Show the archive</label>
      </form>
      {!res.rows.length ? <Empty title={f.archived ? "The archive is empty for this search" : "No jobs match"}><p>Try a shorter search or clear the filters.</p><Link href="/admin/orders" className="btn btn-line mt-4">Clear filters</Link></Empty> : <>
        <div className="overflow-x-auto rounded-lg bg-sheet"><table className="table"><caption className="sr-only">Jobs</caption><thead><tr><th>Job</th><th>Customer</th><th>Product</th><th>Date</th><th>Status</th><th className="text-right!">Total</th></tr></thead><tbody>{res.rows.map(({ order: o, user, product }) => (
          <tr key={o.id} className="hover:bg-stock"><td><Link href={`/admin/orders/${o.id}`} className="flex items-center gap-3 font-bold hover:text-accent"><JobArt id={o.id} stamp={o.updatedAt.getTime()} className="size-12" /><span>{orderNo(o)}{o.reference && <span className="block max-w-44 truncate text-sm font-normal text-soft">{o.reference}</span>}</span></Link></td><td>{user.company ?? user.name}<span className="block text-sm text-soft">{user.email}</span></td><td>{product.name}<span className="block text-sm text-soft">{o.selection.quantity.toLocaleString("en-GB")} at {o.selection.width} × {o.selection.height} mm</span></td><td className="whitespace-nowrap">{dateFmt(o.createdAt)}</td><td><span className="flex flex-wrap gap-1.5"><StageTag stage={o.stage} />{o.stage === "production" && (o.filesReadyAt ? <Tag tone="ok">Print ready</Tag> : <Tag tone="warn">Making files</Tag>)}</span></td><td className="text-right font-bold">{formatMoney(o.gross, o.price.currency)}</td></tr>))}</tbody></table></div>
        <div className="mt-4 flex items-center justify-between"><p className="text-soft">{res.total} {res.total === 1 ? "job" : "jobs"}</p>{res.pages > 1 && <nav aria-label="Pages" className="flex items-center gap-3">{res.page > 1 && <Link className="btn btn-line btn-sm" href={link(res.page - 1)}>Previous</Link>}<span>Page {res.page} of {res.pages}</span>{res.page < res.pages && <Link className="btn btn-line btn-sm" href={link(res.page + 1)}>Next</Link>}</nav>}</div></>}
    </>
  );
}
