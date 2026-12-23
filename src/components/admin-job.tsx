"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, uploadFile } from "@/lib/api";
import { Field, Notice } from "./ui";

/** Shows progress while files are made, calling again until every row is finished. */
export function FileProgress({ orderId }: { orderId: string }) {
  const router = useRouter(), [p, setP] = useState<{ done: number; total: number } | null>(null), [error, setError] = useState<string | null>(null), [tries, setTries] = useState(0);
  useEffect(() => {
    let on = true;
    (async () => { try { for (;;) { const r = await api<{ done: number; total: number; ready: boolean }>(`/api/admin/orders/${orderId}/generate`, "POST"); if (!on) return; setP(r); if (r.ready) { router.refresh(); return; } } } catch (e) { if (on) setError((e as Error).message); } })();
    return () => { on = false; };
  }, [orderId, router, tries]);
  if (error) return <Notice tone="bad" role="alert">{error} <button type="button" className="font-bold underline" onClick={() => { setError(null); setTries(tries + 1); }}>Try again</button></Notice>;
  return <div role="status"><p className="font-bold">{p ? `Making print files: ${p.done} of ${p.total}` : "Making print files…"}</p><progress className="mt-2 h-2 w-full accent-accent" value={p?.done} max={p?.total} /></div>;
}

/** Staff side of proofing: send the current artwork, or attach a proof picture for files we cannot read. */
export function IssueProof({ orderId, version, hasPreview, uploadId }: { orderId: string; version: number; hasPreview: boolean; uploadId?: string }) {
  const router = useRouter(), input = useRef<HTMLInputElement>(null), [note, setNote] = useState(""), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  async function send(file?: File) {
    setBusy("Sending"); setError(null);
    try {
      const preview = file && (await uploadFile(file, "proof", (n) => setBusy(`Uploading ${n}%`)));
      await api(`/api/orders/${orderId}/proofs`, "POST", { message: note || undefined, ...(preview ? { artwork: { kind: "upload", uploadId, previewUploadId: preview.id } } : {}) });
      setNote(""); router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }
  return (
    <div className="grid gap-3">
      <Field label="Note to the customer (optional)">{(p) => <textarea {...p} rows={2} className="field" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {!hasPreview && <Notice tone="warn">This file cannot be previewed automatically. Open the original, export a PDF or PNG, and attach it as the proof.</Notice>}
      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      <div className="flex flex-wrap gap-2">{hasPreview && <button type="button" className="btn btn-main" disabled={Boolean(busy)} onClick={() => send()}>{busy ? `${busy}…` : `Send proof v${version}`}</button>}
        {uploadId && <><input ref={input} type="file" accept=".pdf,.png" className="sr-only" tabIndex={-1} aria-label="Choose a proof file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); e.target.value = ""; }} /><button type="button" className={`btn ${hasPreview ? "btn-line" : "btn-main"}`} disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy && !hasPreview ? `${busy}…` : "Attach a corrected proof and send"}</button></>}</div>
    </div>
  );
}
