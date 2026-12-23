"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, RotateCw, Upload } from "lucide-react";
import { calculatePrice, defaultSelection, formatMoney, formatUnit, validateSelection, type PriceBreakdown, type TaxSettings } from "@/engine/pricing";
import { holePaths, pieceFor } from "@/engine/render";
import { outline, toD } from "@/engine/geometry";
import type { Pricing, ProductConfig, Selection } from "@/engine/types";
import { toQuery } from "@/lib/selection";
import { Field } from "./ui";

export interface ConfigurableProduct { id: string; name: string; config: ProductConfig; pricing: Pricing }

/** Number box that lets people type freely and only reports real numbers. */
/** `lazy` waits for a pause, Enter or leaving the box, so typing 36 never applies a 3 on the way. */
export function NumberInput({ value, onChange, lazy, ...rest }: { value: number; onChange: (n: number) => void; lazy?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(String(value)), [left, setLeft] = useState(0), latest = useRef(onChange), pending = useRef<{ n: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => { latest.current = onChange; });
  useEffect(() => () => clearTimeout(pending.current?.timer), []);
  useEffect(() => { if (Number(text) !== value) setText(Number.isFinite(value) ? String(value) : ""); /* eslint-disable-line */ }, [value, left]);
  const flush = () => { const p = pending.current; if (!p) return; clearTimeout(p.timer); pending.current = null; latest.current(p.n); };
  const send = (n: number) => { if (!lazy) return onChange(n); clearTimeout(pending.current?.timer); pending.current = { n, timer: setTimeout(flush, 500) }; };
  return <input {...rest} inputMode="decimal" className={`field ${rest.className ?? ""}`} value={text} onChange={(e) => { const t = e.target.value.replace(",", "."); if (!/^\d*\.?\d*$/.test(t)) return; setText(t); send(t === "" ? NaN : Number(t)); }} onBlur={() => { if (lazy) { flush(); setLeft(left + 1); } }} onKeyDown={(e) => { if (lazy && e.key === "Enter") flush(); }} />;
}

export function SelectionFields({ config, value: s, onChange, lockQuantity, idle }: { config: ProductConfig; value: Selection; onChange: (s: Selection) => void; lockQuantity?: string; idle?: boolean }) {
  const errors = validateSelection(config, s), set = (p: Partial<Selection>) => onChange({ ...s, ...p });
  const canRotate = s.height >= config.width.min && s.height <= config.width.max && s.width >= config.height.min && s.width <= config.height.max && s.width !== s.height;
  const chip = (on: boolean) => `rounded-md border px-3 py-2 text-left text-[0.95rem] transition-colors duration-150 ${on ? "border-ink bg-ink text-white" : "border-edge bg-sheet text-ink hover:border-ink"}`;
  return (
    <div className="grid gap-5" aria-busy={idle}>
      {config.shapes.length > 1 && (
        <fieldset><legend className="label">Shape</legend>
          <div className="flex flex-wrap gap-2">{config.shapes.map((x) => <button key={x.id} type="button" aria-pressed={s.shape === x.id} className={`${chip(s.shape === x.id)} inline-flex items-center gap-2`} onClick={() => set({ shape: x.id })}><svg viewBox="-1 -1 22 22" className="size-5" aria-hidden><path d={toD(outline(x.id, 20, x.id === "rect" || x.id === "rounded" ? 16 : 20))} fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>{x.label}</button>)}</div>
        </fieldset>
      )}
      <div>
        <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-3">
          <Field label="Width (mm)" error={errors.width} hint={`${config.width.min} to ${config.width.max}`}>{(p) => <NumberInput {...p} value={s.width} onChange={(width) => set({ width })} />}</Field>
          <Field label="Height (mm)" error={errors.height} hint={`${config.height.min} to ${config.height.max}`}>{(p) => <NumberInput {...p} value={s.height} onChange={(height) => set({ height })} />}</Field>
          <button type="button" className="btn btn-line mt-[1.65rem] px-3" disabled={!canRotate} onClick={() => set({ width: s.height, height: s.width })} title={s.width >= s.height ? "Switch to portrait" : "Switch to landscape"}><RotateCw className="size-5" aria-hidden /><span className="sr-only">Swap orientation</span></button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">{config.presets.map((p) => <button key={p.label} type="button" aria-pressed={s.width === p.w && s.height === p.h} className={`${chip(s.width === p.w && s.height === p.h)} py-1.5 text-sm`} onClick={() => set({ width: p.w, height: p.h })}>{p.label}</button>)}</div>
      </div>
      <fieldset><legend className="label">Material</legend>
        <div className="grid gap-2 sm:grid-cols-2">{config.materials.map((m) => <button key={m.id} type="button" aria-pressed={s.material === m.id} className={`${chip(s.material === m.id)} flex items-center gap-3`} onClick={() => set({ material: m.id })}><i aria-hidden className="size-7 shrink-0 rounded-full border border-edge" style={{ background: m.swatch }} /><span><b className="block leading-tight">{m.label}</b>{m.note && <span className="text-sm opacity-80">{m.note}</span>}</span></button>)}</div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {config.options.map((o) => <Field key={o.id} label={o.label}>{(p) => <select {...p} className="field" value={s.options[o.id]} onChange={(e) => set({ options: { ...s.options, [o.id]: e.target.value } })}>{o.choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}</Field>)}
        {lockQuantity ? <div><p className="label">Quantity</p><p className="field border-line bg-stock">{s.quantity.toLocaleString("en-GB")}</p><p className="mt-1.5 text-sm text-soft">{lockQuantity}</p></div>
          : <Field label="Quantity" error={errors.quantity}>{(p) => <NumberInput {...p} inputMode="numeric" value={s.quantity} onChange={(quantity) => set({ quantity })} />}</Field>}
      </div>
    </div>
  );
}

/** Quantity tiers as buttons: the fastest way to see what a bigger run saves. */
export function TierTable({ product, s, tax, onPick }: { product: ConfigurableProduct; s: Selection; tax: TaxSettings; onPick?: (q: number) => void }) {
  const rows = [product.config.quantity.min, ...[...product.pricing.tiers].sort((a, b) => a.from - b.from).map((t) => t.from)].filter((q, i, a) => a.indexOf(q) === i && q <= product.config.quantity.max);
  return (
    <table className="w-full text-[0.95rem]"><caption className="sr-only">Volume discounts</caption>
      <thead><tr className="text-left text-sm opacity-80"><th className="py-1.5 font-bold">Quantity</th><th className="py-1.5 font-bold">You save</th><th className="py-1.5 text-right font-bold">Each, inc. VAT</th></tr></thead>
      <tbody>{rows.map((q, i) => {
        const p = calculatePrice(product.config, product.pricing, { ...s, quantity: q }, tax), on = s.quantity >= q && (i === rows.length - 1 || s.quantity < rows[i + 1]);
        return <tr key={q} className={`border-t border-current/20 ${on ? "font-bold" : ""}`}><td className="py-2">{onPick ? <button type="button" className="underline decoration-current/40 underline-offset-4 hover:decoration-current" onClick={() => onPick(q)}>{q.toLocaleString("en-GB")}+</button> : `${q.toLocaleString("en-GB")}+`}</td><td>{p.discountPct ? `${p.discountPct}%` : "None"}</td><td className="text-right">{formatUnit(p.perUnitGross, tax.currency)}</td></tr>;
      })}</tbody>
    </table>
  );
}

export function PriceLines({ p }: { p: PriceBreakdown }) {
  const row = (label: string, v: number, strong = false) => <div className={`flex justify-between gap-4 py-1 ${strong ? "font-bold" : ""}`}><dt>{label}</dt><dd>{formatMoney(v, p.currency)}</dd></div>;
  return (
    <dl className="text-[0.95rem]">
      {row(`${p.quantity.toLocaleString("en-GB")} at ${formatUnit(p.unitMills / 10, p.currency)}`, p.goods)}
      {p.discount > 0 && row(`Volume discount ${p.discountPct}%`, -p.discount)}
      {p.setup > 0 && row("Setup", p.setup)}
      {p.minimumTopUp > 0 && row("Minimum order top-up", p.minimumTopUp)}
      {p.delivery ? row("Delivery", p.delivery) : <div className="flex justify-between py-1"><dt>Delivery</dt><dd>Free</dd></div>}
      {row(`VAT ${p.vatPct}%`, p.vat)}
    </dl>
  );
}

export function usePrice(product: ConfigurableProduct, s: Selection, tax: TaxSettings) {
  return useMemo(() => (Object.keys(validateSelection(product.config, s)).length ? null : calculatePrice(product.config, product.pricing, s, tax)), [product, s, tax]);
}

/** A dimensioned outline, always drawn in proportion. */
export function Blank({ product, s, children }: { product: ConfigurableProduct; s: Selection; children?: React.ReactNode }) {
  const w = s.width || 1, h = s.height || 1, piece = pieceFor(product.config, { ...s, width: w, height: h }), u = Math.max(w, h) / 100, m = u * 16;
  return (
    <svg viewBox={`${-m} ${-m * 0.4} ${w + m * 1.4} ${h + m * 1.4}`} className="h-full max-h-full w-full" role="img" aria-label={`Outline ${w} by ${h} millimetres`}>
      <path d={toD(outline(s.shape, w, h))} fill={piece.ground} stroke="currentColor" strokeWidth={u * 0.5} />
      {holePaths(piece).map((c, i) => <path key={i} d={toD(c)} fill="none" stroke="#14171a" strokeWidth={u * 0.4} />)}
      {children}
      <g stroke="currentColor" strokeWidth={u * 0.4} fill="none"><path d={`M0 ${h + u * 6}H${w}M0 ${h + u * 4}v${u * 4}M${w} ${h + u * 4}v${u * 4}M${-u * 6} 0V${h}M${-u * 8} 0h${u * 4}M${-u * 8} ${h}h${u * 4}`} /></g>
      <g fill="currentColor" fontSize={u * 6} fontWeight="700" textAnchor="middle"><text x={w / 2} y={h + u * 13.5}>{w} mm</text><text transform={`translate(${-u * 10} ${h / 2}) rotate(-90)`}>{h} mm</text></g>
    </svg>
  );
}

/** Product page: configure, see the price change, then design or upload. */
export function Configurator({ product, tax, initial }: { product: ConfigurableProduct; tax: TaxSettings; initial: Selection }) {
  const [s, setS] = useState(initial), price = usePrice(product, s, tax), q = toQuery(s);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_23rem]">
      <SelectionFields config={product.config} value={s} onChange={setS} />
      <aside className="self-start rounded-lg bg-ink p-6 text-white lg:sticky lg:top-6" aria-label="Price">
        <div aria-live="polite">
          <p className="font-head text-6xl font-bold leading-none tracking-tight">{price ? formatMoney(price.gross, price.currency) : "–"}</p>
          <p className="mt-2 text-[#c3cbd0]">{price ? `Total with VAT and ${price.delivery ? "" : "free "}delivery. ${formatUnit(price.perUnitGross, price.currency)} each${price.delivery ? " before delivery" : ""}.` : "Fix the highlighted fields to see a price."}</p>
          {price?.nextTier && <p className="mt-3 rounded-md bg-white/10 px-3 py-2 text-[0.95rem]">Order {price.nextTier.from.toLocaleString("en-GB")} or more and save {price.nextTier.pct}%. <button type="button" className="font-bold underline underline-offset-4" onClick={() => setS({ ...s, quantity: price.nextTier!.from })}>Try it</button></p>}
        </div>
        <div className="mt-5 grid gap-2.5">
          <Link aria-disabled={!price} href={price ? `/design/${product.id}?${q}` : "#"} className={`btn btn-main ${price ? "" : "pointer-events-none opacity-50"}`}>Design it here<ArrowRight className="size-5" aria-hidden /></Link>
          <Link aria-disabled={!price} href={price ? `/upload/${product.id}?${q}` : "#"} className={`btn border border-white/40 hover:border-white ${price ? "" : "pointer-events-none opacity-50"}`}><Upload className="size-5" aria-hidden />Upload finished artwork</Link>
        </div>
        {price && <details className="mt-5 border-t border-white/20 pt-4"><summary className="font-bold">Price breakdown</summary><div className="mt-2 text-[#dfe4e6]"><PriceLines p={price} /></div></details>}
        <div className="mt-4 border-t border-white/20 pt-3 text-[#dfe4e6]"><TierTable product={product} s={s} tax={tax} onPick={(quantity) => setS({ ...s, quantity })} /></div>
      </aside>
    </div>
  );
}

/** Home page calculator: any product, the four choices that move the price. */
export function QuickPrice({ products, tax }: { products: ConfigurableProduct[]; tax: TaxSettings }) {
  const [product, setProduct] = useState(products[0]), [s, setS] = useState(() => defaultSelection(products[0].config)), price = usePrice(product, s, tax), errors = validateSelection(product.config, s);
  const box = "field border-white/35 bg-transparent text-white hover:border-white [&>option]:text-ink";
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
      <div className="grid gap-4">
        <Field label="Product">{(p) => <select {...p} className={box} value={product.id} onChange={(e) => { const n = products.find((x) => x.id === e.target.value)!; setProduct(n); setS(defaultSelection(n.config)); }}>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Width (mm)">{(p) => <NumberInput {...p} aria-invalid={Boolean(errors.width)} className={box} value={s.width} onChange={(width) => setS({ ...s, width })} />}</Field>
          <Field label="Height (mm)">{(p) => <NumberInput {...p} aria-invalid={Boolean(errors.height)} className={box} value={s.height} onChange={(height) => setS({ ...s, height })} />}</Field>
          <Field label="Material">{(p) => <select {...p} className={box} value={s.material} onChange={(e) => setS({ ...s, material: e.target.value })}>{product.config.materials.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>}</Field>
          <Field label="Quantity">{(p) => <NumberInput {...p} aria-invalid={Boolean(errors.quantity)} className={box} value={s.quantity} onChange={(quantity) => setS({ ...s, quantity })} />}</Field>
        </div>
        <div className="mt-2 text-[#dfe4e6]"><TierTable product={product} s={s} tax={tax} onPick={(quantity) => setS({ ...s, quantity })} /></div>
      </div>
      <div className="grid gap-6">
        <div className="h-60 text-[#c3cbd0] sm:h-72"><Blank product={product} s={s} /></div>
        <div aria-live="polite" className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div><p className="font-head text-[clamp(3.6rem,8vw,5.6rem)] font-bold leading-[0.85] tracking-tight">{price ? formatMoney(price.gross, price.currency) : "–"}</p>
            <p className="mt-3 text-[#c3cbd0]">{price ? `${formatUnit(price.perUnitGross, price.currency)} each${price.delivery ? " before delivery" : ""}. Total includes VAT and ${price.delivery ? "" : "free "}delivery.` : Object.values(errors)[0]}</p></div>
          <Link href={`/products/${product.id}?${price ? toQuery(s) : ""}`} className="btn btn-main">Continue<ArrowRight className="size-5" aria-hidden /></Link>
        </div>
      </div>
    </div>
  );
}
