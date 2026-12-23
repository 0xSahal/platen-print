import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Action } from "@/components/action";
import { dateFmt, Empty, Tag } from "@/components/ui";
import { toQuery } from "@/lib/selection";
import { requireUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";

export const metadata: Metadata = { title: "Saved designs" };
export default async function Designs() {
  const user = await requireUser("/account/designs"), all = await (await getDb()).query.designs.findMany({ where: eq(schema.designs.userId, user.id), orderBy: desc(schema.designs.updatedAt), with: { product: true } });
  return (
    <><h1 className="text-5xl">Saved designs</h1><p className="mb-8 mt-3 max-w-prose text-soft">The score shows how ready a design is to print. It drops for missing lists, text that does not fit and soft images.</p>
      {!all.length ? <Empty title="Nothing saved yet"><p>Designs you save, and any artwork you approve, will appear here.</p><Link href="/work" className="btn btn-main mt-5">Browse starting points</Link></Empty> : (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{all.map((d) => (
          <li key={d.id} className="flex flex-col rounded-lg bg-sheet p-4">
            { }
            <div className="rounded-md bg-stock p-4"><img src={`/api/designs/${d.id}/image?v=${d.updatedAt.getTime()}`} alt="" loading="lazy" className="h-44 w-full object-contain" /></div>
            <h2 className="mt-4 text-xl">{d.name}</h2>
            <p className="mt-1 text-[0.95rem] text-soft">{d.product.name}, {d.selection.width} × {d.selection.height} mm, {d.selection.quantity.toLocaleString("en-GB")} pieces. {dateFmt(d.updatedAt)}</p>
            <div className="mt-3 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-sm bg-well" role="meter" aria-valuenow={d.score} aria-valuemin={0} aria-valuemax={100} aria-label="Print readiness"><i className={`block h-full ${d.score >= 90 ? "bg-ok" : d.score >= 60 ? "bg-yellow" : "bg-bad"}`} style={{ width: `${d.score}%` }} /></div><b>{d.score}/100</b>{d.approvedOrderId && <Tag tone="ok">Approved</Tag>}</div>
            <div className="mt-4 flex flex-wrap gap-2 pt-1">{d.approvedOrderId && <Action url={`/api/orders/${d.approvedOrderId}/reorder`} go="/checkout/{id}" className="btn btn-main btn-sm">Reorder</Action>}<Link href={d.artwork.kind === "design" ? `/design/${d.productId}?design=${d.id}` : `/upload/${d.productId}?${toQuery(d.selection)}`} className="btn btn-line btn-sm">{d.artwork.kind === "design" ? "Edit" : "Upload a new version"}</Link><Action url={`/api/designs/${d.id}`} method="DELETE" className="btn btn-bare btn-sm" confirm={{ title: `Delete ${d.name}?`, body: "This removes the saved design. Orders already placed are not affected.", yes: "Delete design" }}>Delete</Action></div>
          </li>))}</ul>)}</>
  );
}
