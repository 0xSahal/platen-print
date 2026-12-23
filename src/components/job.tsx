import { STAGE_INFO, STAGES, type Stage } from "@/engine/pipeline";
import type { Product } from "@/server/db/schema";
import type { Selection } from "@/engine/types";
import { timeFmt } from "./ui";

export const JobArt = ({ id, stamp, className = "size-16" }: { id: string; stamp: string | number; className?: string }) => <span className={`block shrink-0 rounded-md bg-stock p-1.5 ${className}`}><img src={`/api/orders/${id}/image?v=${stamp}`} alt="" loading="lazy" className="size-full object-contain" /></span>;

/** The specification as printed on a job ticket. */
export function Spec({ product, s }: { product: Pick<Product, "name" | "config">; s: Selection }) {
  const c = product.config, rows = [["Product", product.name], ["Size", `${s.width} × ${s.height} mm`], ...(c.shapes.length > 1 ? [["Shape", c.shapes.find((x) => x.id === s.shape)?.label ?? s.shape]] : []), ["Material", c.materials.find((m) => m.id === s.material)?.label ?? s.material], ...c.options.map((o) => [o.label, o.choices.find((x) => x.id === s.options[o.id])?.label ?? "Not set"]), ["Quantity", s.quantity.toLocaleString("en-GB")]];
  return <dl className="text-[0.95rem]">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-2 last:border-0"><dt className="text-soft">{k}</dt><dd className="text-right font-bold">{v}</dd></div>)}</dl>;
}

export function Pipeline({ stage }: { stage: Stage }) {
  const at = STAGES.indexOf(stage);
  return <ol className="grid grid-cols-6 gap-1" aria-label="Progress">{STAGES.map((s, i) => <li key={s} aria-current={i === at ? "step" : undefined}><span className={`block h-2 rounded-sm ${i < at || stage === "completed" ? "bg-ok" : i === at ? "bg-accent" : "bg-line"}`} /><span className={`mt-1.5 block text-xs sm:text-sm ${i === at ? "font-bold" : "text-soft max-sm:sr-only"}`}>{STAGE_INFO[s].label}</span></li>)}</ol>;
}

const ACTION: Record<string, string> = { issued: "issued", approved: "approved", changes_requested: "sent back for changes", superseded: "replaced", reopened: "reopened, approval withdrawn" };
export function ProofLog({ events }: { events: { id: string; version: number; action: string; actor: string; note: string | null; createdAt: Date }[] }) {
  if (!events.length) return <p className="text-soft">Nothing yet.</p>;
  return <ol className="grid gap-3">{events.map((e) => <li key={e.id} className="text-[0.95rem]"><p><b>Proof v{e.version} {ACTION[e.action]}</b></p><p className="text-soft">{e.actor}, <time dateTime={e.createdAt.toISOString()}>{timeFmt(e.createdAt)}</time></p>{e.note && <p className="mt-1 rounded-md bg-stock px-3 py-2">{e.note}</p>}</li>)}</ol>;
}
