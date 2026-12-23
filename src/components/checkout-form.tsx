"use client";
import { useState } from "react";
import { formatMoney, type TaxSettings } from "@/engine/pricing";
import type { Selection } from "@/engine/types";
import type { Address } from "@/server/db/schema";
import { api, ApiError } from "@/lib/api";
import { NumberInput, PriceLines, usePrice, type ConfigurableProduct } from "./configurator";
import { Field, Notice } from "./ui";

const FIELDS: [keyof Address, string, string][] = [["name", "Deliver to", "name"], ["line1", "Address", "address-line1"], ["line2", "Address line 2 (optional)", "address-line2"], ["city", "Town or city", "address-level2"], ["postcode", "Postcode", "postal-code"], ["country", "Country", "country-name"]];

export function CheckoutForm({ order, product, tax, address, cancelled, payLabel, testCard }: { order: { id: string; selection: Selection; reference: string | null; list: boolean }; product: ConfigurableProduct; tax: TaxSettings; address: Address | null; cancelled: boolean; payLabel: string; testCard: boolean }) {
  const [s, setS] = useState(order.selection), [a, setA] = useState<Address>(address ?? { name: "", line1: "", line2: "", city: "", postcode: "", country: "United Kingdom" }), [ref, setRef] = useState(order.reference ?? ""), [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null);
  const price = usePrice(product, s, tax), { min, max } = product.config.quantity;
  async function pay(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api(`/api/orders/${order.id}`, "PATCH", { quantity: s.quantity, address: { ...a, line2: a.line2 || undefined }, reference: ref });
      window.location.assign((await api<{ url: string }>(`/api/orders/${order.id}/pay`, "POST")).url);
    } catch (x) { setError(x as ApiError); setBusy(false); }
  }
  return (
    <form onSubmit={pay} noValidate className="grid items-start gap-8 lg:grid-cols-[1.3fr_1fr]">
      <div className="panel grid gap-5">
        {cancelled && <Notice tone="warn" role="status">The payment was cancelled. Nothing was charged, and your order is still here.</Notice>}
        <h2 className="text-2xl">Delivery</h2>
        <div className="grid gap-4 sm:grid-cols-2">{FIELDS.map(([k, label, auto]) => <div key={k} className={k === "line1" || k === "line2" || k === "name" ? "sm:col-span-2" : ""}><Field label={label} error={error?.fields[`address.${k}`]}>{(p) => <input {...p} autoComplete={auto} className="field" value={a[k] ?? ""} onChange={(e) => setA({ ...a, [k]: e.target.value })} />}</Field></div>)}</div>
        <Field label="Your reference (optional)" hint="A name or purchase order number that helps you find this job">{(p) => <input {...p} className="field" maxLength={80} value={ref} onChange={(e) => setRef(e.target.value)} />}</Field>
      </div>
      <div className="panel grid gap-5"><h2 className="text-2xl">Price</h2>
        {order.list ? <p><b>{s.quantity} pieces</b>, one for each row in your list.</p> : <Field label="Quantity" error={price ? undefined : `Enter ${min} to ${max.toLocaleString("en-GB")}`}>{(p) => <NumberInput {...p} inputMode="numeric" value={s.quantity} onChange={(quantity) => setS({ ...s, quantity })} />}</Field>}
        {price && <PriceLines p={price} />}
        {price?.nextTier && !order.list && <p className="text-[0.95rem] text-soft">Order {price.nextTier.from.toLocaleString("en-GB")} or more to save {price.nextTier.pct}%.</p>}
        <p className="flex items-baseline justify-between border-t border-edge pt-4" aria-live="polite"><b>Total</b><b className="font-head text-4xl">{price ? formatMoney(price.gross, price.currency) : "–"}</b></p>
        {error && <Notice tone="bad" role="alert">{error.message}</Notice>}
        {testCard && <Notice>Stripe is in test mode, so no money moves. Pay with card <b className="whitespace-nowrap">4242 4242 4242 4242</b>, any future date and any CVC.</Notice>}
        <button className="btn btn-main" disabled={busy || !price}>{busy ? "One moment…" : payLabel}</button>
        <p className="text-sm text-soft">Nothing prints until you approve the proof.</p></div>
    </form>
  );
}
