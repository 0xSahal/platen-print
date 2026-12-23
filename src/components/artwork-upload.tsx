"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { formatMoney, type TaxSettings } from "@/engine/pricing";
import { outline, toD } from "@/engine/geometry";
import { holePaths, pieceFor, uploadPaint } from "@/engine/render";
import type { Selection } from "@/engine/types";
import { api, imageUrl, uploadFile, type UploadResult } from "@/lib/api";
import { toQuery } from "@/lib/selection";
import { usePrice, type ConfigurableProduct } from "./configurator";
import { Notice } from "./ui";

/** The upload path: finished file in, checked preview out. Also used to send a corrected file for an order. */
export function ArtworkUpload({ product, selection, tax, order }: { product: ConfigurableProduct; selection: Selection; tax: TaxSettings; order?: { id: string; back: string } }) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [file, setFile] = useState<UploadResult | null>(null), [over, setOver] = useState(false);
  const { config } = product, p = pieceFor(config, selection), price = usePrice(product, selection, tax), b = p.bleed, trim = toD(outline(p.shape, p.w, p.h));
  const art = file?.hasPreview && file.meta.pxW && file.meta.pxH ? uploadPaint(file.id, { w: file.meta.pxW, h: file.meta.pxH }, p) : null;
  const notes = [...(file?.meta.notes ?? [])];
  if (art?.kind === "image" && b && Math.abs(art.w - (p.w + 2 * b)) > 0.01) notes.push(Math.abs(file!.meta.pxW! / file!.meta.pxH! / (p.w / p.h) - 1) > 0.02 ? "This file is a different shape from your size, so it sits inside the edge" : `No bleed found. If colour runs to the edge, add ${b} mm on every side`);
  if (file && !file.meta.mmW && file.meta.pxW) { const dpi = Math.round(file.meta.pxW / (p.w / 25.4)); if (dpi < 200) notes.push(`About ${dpi} dpi at this size, so it may look soft`); }

  async function take(f?: File) {
    if (!f) return;
    setError(null); setFile(null); setBusy("Uploading");
    try { setFile(await uploadFile(f, "artwork", (n) => setBusy(n < 100 ? `Uploading ${n}%` : "Checking the file"))); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function go() {
    setBusy("Sending"); setError(null);
    try {
      const artwork = { kind: "upload", uploadId: file!.id };
      if (order) { await api(`/api/orders/${order.id}/proofs`, "POST", { artwork, variableData: null }); location.assign(order.back); }
      else { const r = await api<{ id: string }>("/api/orders", "POST", { productId: product.id, selection, artwork, variableData: null }); location.assign(`/checkout/${r.id}`); }
    } catch (e) { setError((e as Error).message); setBusy(null); }
  }
  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <div className="grid gap-5">
        <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }} className={`grid place-items-center gap-3 rounded-lg border-2 border-dashed bg-sheet px-6 py-12 text-center transition-colors ${over ? "border-accent bg-accent-wash" : "border-edge"}`}>
          <FileUp className="size-9" aria-hidden /><p className="text-lg font-bold">{file ? file.name : "Drop your file here"}</p>
          <input ref={input} type="file" accept=".pdf,.svg,.ai,.png" className="sr-only" tabIndex={-1} aria-label="Choose an artwork file" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="btn btn-line" disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy ? `${busy}…` : file ? "Choose another file" : "Choose a file"}</button><p className="text-sm text-soft">PDF, SVG, AI or PNG, up to 40 MB</p>
        </div>
        {error && <Notice tone="bad" role="alert">{error}</Notice>}
        {file && (notes.length ? <Notice tone="warn"><ul className="grid gap-1">{notes.map((n) => <li key={n}>{n}.</li>)}</ul></Notice> : <Notice tone="ok">The file matches your size and looks ready to print.</Notice>)}
        {!order && <p>Our team checks every uploaded file, then sends a proof for you to approve.</p>}
      </div>
      <div className="grid gap-5"><div className="rounded-lg bg-well p-6"><svg viewBox={`${-b - 4} ${-b - 4} ${p.w + 2 * b + 8} ${p.h + 2 * b + 8}`} className="mx-auto max-h-[26rem] w-full" role="img" aria-label="Your file placed on the product">
        <defs><clipPath id="u-trim"><path d={trim} /></clipPath></defs>
        <path d={trim} fill={p.ground} />
        {art?.kind === "image" && <><image href={imageUrl(file!.id, p.mono)} x={art.x - art.w / 2} y={art.y - art.h / 2} width={art.w} height={art.h} preserveAspectRatio="none" opacity={0.25} /><image clipPath="url(#u-trim)" href={imageUrl(file!.id, p.mono)} x={art.x - art.w / 2} y={art.y - art.h / 2} width={art.w} height={art.h} preserveAspectRatio="none" /></>}
        {holePaths(p).map((h, i) => <path key={i} d={toD(h)} fill="#dfe4e6" />)}<path d={trim} fill="none" stroke="#14171a" strokeWidth={Math.max(p.w, p.h) * 0.004} /></svg><p className="mt-3 text-center text-sm">{p.w} × {p.h} mm{b ? `, or ${p.w + 2 * b} × ${p.h + 2 * b} mm with bleed` : ""}</p></div>
        <div className="flex flex-wrap items-center justify-between gap-4">{!order && <p><b className="block font-head text-4xl leading-none">{price ? formatMoney(price.gross, price.currency) : "–"}</b><span className="text-soft">{selection.quantity.toLocaleString("en-GB")} pieces. <Link className="link" href={`/products/${product.id}?${toQuery(selection)}`}>Change</Link></span></p>}
          <button type="button" className="btn btn-main" disabled={!file || Boolean(busy)} onClick={go}>{order ? "Send as the next proof" : "Continue to checkout"}</button></div></div>
    </div>
  );
}
