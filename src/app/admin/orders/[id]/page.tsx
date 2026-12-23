import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Download } from "lucide-react";
import { Action } from "@/components/action";
import { FileProgress, IssueProof } from "@/components/admin-job";
import { Pipeline, ProofLog, Spec } from "@/components/job";
import { ProofReview } from "@/components/proof-review";
import { Notice, StageTag, Tag, timeFmt } from "@/components/ui";
import { STAGE_INFO } from "@/engine/pipeline";
import { formatMoney } from "@/engine/pricing";
import { proofView } from "@/lib/proof-view";
import { requireAdmin } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { isUuid } from "@/server/http";
import { orNotFound } from "@/server/page";
import { listFiles } from "@/server/services/files";
import { getOrder, orderNo } from "@/server/services/orders";

export const metadata: Metadata = { title: "Job" };
const size = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export default async function Job({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params; if (!isUuid(id)) notFound();
  const o = await orNotFound(getOrder(id, await requireAdmin(`/admin/orders/${id}`))), files = await listFiles(id), latest = o.proofs[0], art = latest?.artwork ?? o.artwork, open = ["order", "artwork", "proof"].includes(o.stage);
  const up = art.kind === "upload" ? await (await getDb()).query.uploads.findFirst({ where: eq(schema.uploads.id, art.previewUploadId ?? art.uploadId) }) : null, original = o.artwork.kind === "upload" ? (art.kind === "upload" ? art.uploadId : o.artwork.uploadId) : null, rows = files.filter((f) => f.rowIndex !== null), whole = files.filter((f) => f.rowIndex === null);
  const FileLink = ({ f }: { f: (typeof files)[number] }) => <li className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0"><a href={`/api/admin/files/${f.id}`} className="min-w-0 break-all font-bold hover:text-accent hover:underline">{f.name}</a><span className="shrink-0 text-sm text-soft">{size(f.size)}</span></li>;
  return (
    <>
      <Link href="/admin/orders" className="link">All jobs</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-4xl">{orderNo(o)}{o.reference ? `, ${o.reference}` : ""}</h1><p className="mt-2 flex flex-wrap items-center gap-2"><StageTag stage={o.stage} />{o.filesReadyAt && <Tag tone="ok">Ready for production</Tag>}{o.archivedAt && <Tag>Archived</Tag>}<span className="text-soft">{o.user.company ?? o.user.name}, {o.user.email}</span></p></div>
        <div className="flex flex-wrap items-start gap-2">
          {o.stage === "production" && <Action url={`/api/admin/orders/${id}/stage`} data={{ to: "completed" }} className="btn btn-main" disabled={!o.filesReadyAt} confirm={{ title: "Mark this job complete?", body: "The customer will be emailed that their order is finished and on its way.", yes: "Mark complete" }}>Mark complete</Action>}
          {["proof", "production"].includes(o.stage) && <Action url={`/api/admin/orders/${id}/stage`} data={{ to: "artwork" }} className="btn btn-line" confirm={{ title: "Send back to artwork?", body: o.stage === "production" ? "This withdraws the customer's approval and locks the print files. They will need to approve a new proof." : "The current proof will be replaced, and you will need to send a new version.", yes: "Send back" }}>Back to artwork</Action>}
          {["completed", "quote"].includes(o.stage) && <Action url={`/api/admin/orders/${id}/archive`} data={{ archived: !o.archivedAt }} className="btn btn-line">{o.archivedAt ? "Restore from archive" : "Archive"}</Action>}
        </div></div>
      <Pipeline stage={o.stage} />
      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="grid gap-6">
          <section className="panel"><h2 className="mb-3 text-2xl">Print files</h2>
            {o.approvedProofId ? (o.filesReadyAt ? <><a href={`/api/admin/orders/${id}/download`} className="btn btn-main mb-3"><Download className="size-5" aria-hidden />Download all ({files.length})</a><ul>{whole.map((f) => <FileLink key={f.id} f={f} />)}</ul>{rows.length > 0 && <details className="mt-3"><summary className="font-bold">One PDF and PNG for each row ({rows.length})</summary><ul className="mt-2 max-h-96 overflow-auto">{rows.map((f) => <FileLink key={f.id} f={f} />)}</ul></details>}</> : <FileProgress orderId={id} />) : <Notice>Locked. Print files are made when the customer approves a proof.</Notice>}</section>
          {open && o.paidAt && o.stage !== "proof" && <section className="panel"><h2 className="mb-3 text-2xl">Send a proof</h2>{o.proofEvents.find((e) => e.action === "changes_requested") && latest?.status === "changes_requested" && <div className="mb-4"><Notice tone="warn"><b>The customer asked:</b> {o.proofEvents.find((e) => e.action === "changes_requested")!.note}</Notice></div>}
            {art.kind === "design" ? <><p className="mb-3">Open the artwork, make the change and send it as proof v{(latest?.version ?? 0) + 1}.</p><Link href={`/design/${o.productId}?order=${id}`} className="btn btn-main">Edit artwork</Link></> : <><p className="mb-3">Customer file: <a className="link" href={`/api/uploads/${original}/content`}>download the original</a>.{up?.meta?.notes?.length ? ` ${up.meta.notes.join(". ")}.` : ""}</p><IssueProof orderId={id} version={(latest?.version ?? 0) + 1} hasPreview={Boolean(up?.previewKey)} uploadId={original ?? undefined} /></>}</section>}
          <section className="panel"><h2 className="mb-3 text-2xl">Proofs</h2><ProofReview key={latest?.id} proofs={o.proofs.map(proofView)} canDecide={false} />{o.stage === "proof" && <p className="mt-4 text-soft">Waiting for the customer. Only they can approve their artwork.</p>}</section>
        </div>
        <div className="grid gap-6">
          <section className="panel"><h2 className="mb-2 text-2xl">Job ticket</h2><Spec product={o.product} s={o.selection} />{o.reorderOf && <p className="mt-3">Reorder of <Link className="link" href={`/admin/orders/${o.reorderOf}`}>an earlier job</Link></p>}{o.address && <address className="mt-3 border-t border-line pt-3 not-italic">{[o.address.name, o.address.line1, o.address.line2, o.address.city, o.address.postcode, o.address.country].filter(Boolean).join(", ")}</address>}<p className="mt-3 border-t border-line pt-3">{o.paidAt ? <>Paid <b>{formatMoney(o.gross, o.price.currency)}</b> by {o.paymentProvider === "stripe" ? "Stripe" : "test payment"}. <a className="link" href={`/api/orders/${id}/invoice`}>Invoice</a></> : <>Quoted at <b>{formatMoney(o.gross, o.price.currency)}</b>, not paid</>}</p></section>
          <section className="panel"><h2 className="mb-3 text-2xl">Approval record</h2><ProofLog events={o.proofEvents} /></section>
          <section className="panel"><h2 className="mb-3 text-2xl">Stage history</h2><ol className="grid gap-3 text-[0.95rem]">{o.events.map((e) => <li key={e.id}><b>{STAGE_INFO[e.toStage].label}</b>{e.note ? `: ${e.note}` : ""}<span className="block text-soft">{e.actor}, {timeFmt(e.createdAt)}</span></li>)}</ol></section>
        </div>
      </div>
    </>
  );
}
