"use client";
import { useState } from "react";
import type { TaxSettings } from "@/engine/pricing";
import { api } from "@/lib/api";
import { NumberInput } from "./configurator";
import { Field, Notice } from "./ui";

export function TaxForm({ initial }: { initial: TaxSettings }) {
  const [t, setT] = useState(initial), [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api("/api/admin/settings", "PUT", t); setNote({ tone: "ok", text: "Saved. New quotes use these rates. Paid orders keep their price." }); } catch (x) { setNote({ tone: "bad", text: (x as Error).message }); } setBusy(false); };
  return <form onSubmit={save} className="panel grid max-w-xl gap-4"><Field label="Currency">{(p) => <select {...p} className="field" value={t.currency} onChange={(e) => setT({ ...t, currency: e.target.value })}>{["GBP", "EUR", "USD", "INR"].map((c) => <option key={c}>{c}</option>)}</select>}</Field><Field label="VAT (%)">{(p) => <NumberInput {...p} value={t.vatPct} onChange={(vatPct) => setT({ ...t, vatPct })} />}</Field><Field label="Delivery charge before VAT">{(p) => <NumberInput {...p} value={t.deliveryPence / 100} onChange={(n) => setT({ ...t, deliveryPence: Math.round(n * 100) })} />}</Field><Field label="Free delivery from, before VAT">{(p) => <NumberInput {...p} value={t.freeDeliveryFrom / 100} onChange={(n) => setT({ ...t, freeDeliveryFrom: Math.round(n * 100) })} />}</Field>{note && <Notice tone={note.tone} role="status">{note.text}</Notice>}<button className="btn btn-main w-fit" disabled={busy}>Save</button></form>;
}
