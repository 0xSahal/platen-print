"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { Field, Notice, Tag, type Tone } from "./ui";

export interface ProofView { id: string; version: number; status: "pending" | "approved" | "changes_requested" | "superseded"; message: string | null; rows: string[] | null; date: string }
const STATUS: Record<ProofView["status"], [string, Tone]> = { pending: ["Waiting for approval", "accent"], approved: ["Approved", "ok"], changes_requested: ["Changes requested", "warn"], superseded: ["Replaced", "neutral"] };

/** Every version side by side in tabs, with the approval decision for the current one. */
export function ProofReview({ proofs, editHref, canDecide }: { proofs: ProofView[]; editHref?: string; canDecide: boolean }) {
  const router = useRouter(), [at, setAt] = useState(proofs[0]?.id), [row, setRow] = useState(0), [checked, setChecked] = useState(false), [asking, setAsking] = useState(false), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const p = proofs.find((x) => x.id === at) ?? proofs[0];
  if (!p) return <p className="text-soft">No proof has been issued yet.</p>;
  const src = `/api/proofs/${p.id}/preview${p.rows ? `?row=${row}` : ""}`, [label, tone] = STATUS[p.status];
  async function send(kind: "approve" | "changes") {
    setBusy(true); setError(null);
    try { await api(`/api/proofs/${p.id}/${kind}`, "POST", kind === "changes" ? { note } : undefined); setAsking(false); setNote(""); router.refresh(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Proof versions">{proofs.map((x) => <button key={x.id} type="button" aria-pressed={x.id === p.id} onClick={() => { setAt(x.id); setRow(0); }} className={`min-h-10 rounded-md border px-3.5 font-bold ${x.id === p.id ? "border-ink bg-ink text-white" : "border-edge bg-sheet hover:border-ink"}`}>v{x.version}</button>)}<Tag tone={tone}>{label}</Tag><span className="text-sm text-soft">{p.date}</span></div>
      { }
      <div className="grid min-h-72 place-items-center rounded-lg bg-well p-3 sm:p-6"><img key={src} src={src} alt={`Proof version ${p.version}${p.rows ? `, ${p.rows[row]}` : ""}`} className="max-h-[34rem] w-full object-contain" /></div>
      {p.rows && <div className="flex items-center justify-between gap-3"><button type="button" className="btn btn-line btn-sm" disabled={!row} onClick={() => setRow(row - 1)} aria-label="Previous piece"><ChevronLeft className="size-5" /></button><p className="text-center"><b>{p.rows[row]}</b><span className="block text-sm text-soft">Piece {row + 1} of {p.rows.length}</span></p><button type="button" className="btn btn-line btn-sm" disabled={row >= p.rows.length - 1} onClick={() => setRow(row + 1)} aria-label="Next piece"><ChevronRight className="size-5" /></button></div>}
      {p.message && <Notice>{p.message}</Notice>}
      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      {canDecide && p.status === "pending" && (asking ? (
        <div className="grid gap-3 rounded-lg border border-edge p-4"><Field label="What should we change?">{(f) => <textarea {...f} rows={4} className="field" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field><div className="flex flex-wrap gap-3"><button type="button" className="btn btn-main" disabled={busy || note.trim().length < 5} onClick={() => send("changes")}>{busy ? "Sending…" : "Send to our team"}</button><button type="button" className="btn btn-line" onClick={() => setAsking(false)}>Cancel</button></div></div>
      ) : (
        <div className="grid gap-4 rounded-lg border border-edge p-4"><label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-accent" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>I have checked the spelling, size and colours. I understand it will be printed exactly like this.</span></label>
          <div className="flex flex-wrap gap-3"><button type="button" className="btn btn-main" disabled={!checked || busy} onClick={() => send("approve")}>{busy ? "Approving…" : `Approve v${p.version} for print`}</button><button type="button" className="btn btn-line" onClick={() => setAsking(true)}>Ask for changes</button>{editHref && <Link href={editHref} className="btn btn-line">Edit it myself</Link>}</div></div>
      ))}
    </div>
  );
}
