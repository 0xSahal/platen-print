"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Address } from "@/server/db/schema";
import { api, ApiError } from "@/lib/api";
import { Field, Notice } from "./ui";

function useSubmit(fn: (f: Record<string, string>) => Promise<unknown>, done: string) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null), [ok, setOk] = useState(false);
  return { busy, error, note: error ? <Notice tone="bad" role="alert">{error.message}</Notice> : ok ? <Notice tone="ok" role="status">{done}</Notice> : null, submit: async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget; setBusy(true); setError(null); setOk(false); try { await fn(Object.fromEntries(new FormData(form)) as Record<string, string>); setOk(true); } catch (x) { setError(x as ApiError); } setBusy(false); } };
}

export function ProfileForm({ user }: { user: { name: string; email: string; company: string | null; phone: string | null; address: Address | null } }) {
  const router = useRouter(), s = useSubmit(async (f) => { const has = f.line1 || f.city || f.postcode; await api("/api/me", "PATCH", { name: f.name, company: f.company || null, phone: f.phone || null, address: has ? { name: f.deliverTo || f.name, line1: f.line1, line2: f.line2 || undefined, city: f.city, postcode: f.postcode, country: f.country } : null }); router.refresh(); }, "Profile saved");
  const input = (name: string, label: string, value: string | null | undefined, auto: string, key = name) => <Field label={label} error={s.error?.fields[key]}>{(p) => <input {...p} name={name} defaultValue={value ?? ""} autoComplete={auto} className="field" />}</Field>, a = user.address;
  return <form onSubmit={s.submit} noValidate className="panel grid gap-4"><h2 className="text-2xl">Profile</h2><p className="text-soft">Signed in as {user.email}</p>{input("name", "Your name", user.name, "name")}{input("company", "Business or club", user.company, "organization")}{input("phone", "Phone", user.phone, "tel")}<h3 className="mt-3 text-xl">Usual delivery address</h3>{input("deliverTo", "Deliver to", a?.name, "name", "address.name")}{input("line1", "Address", a?.line1, "address-line1", "address.line1")}{input("line2", "Address line 2 (optional)", a?.line2, "address-line2", "address.line2")}<div className="grid gap-4 sm:grid-cols-2">{input("city", "Town or city", a?.city, "address-level2", "address.city")}{input("postcode", "Postcode", a?.postcode, "postal-code", "address.postcode")}</div>{input("country", "Country", a?.country ?? "United Kingdom", "country-name", "address.country")}{s.note}<button className="btn btn-main w-fit" disabled={s.busy}>{s.busy ? "Saving…" : "Save profile"}</button></form>;
}
export function PasswordForm() {
  const s = useSubmit((f) => api("/api/me/password", "POST", f), "Password changed");
  return <form onSubmit={s.submit} noValidate className="panel grid gap-4"><h2 className="text-2xl">Password</h2><Field label="Current password" error={s.error?.fields.current}>{(p) => <input {...p} name="current" type="password" autoComplete="current-password" className="field" />}</Field><Field label="New password" hint="At least 8 characters" error={s.error?.fields.password}>{(p) => <input {...p} name="password" type="password" autoComplete="new-password" className="field" />}</Field>{s.note}<button className="btn btn-line w-fit" disabled={s.busy}>Change password</button></form>;
}
