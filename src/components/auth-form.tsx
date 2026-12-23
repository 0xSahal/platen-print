"use client";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { Field, Notice } from "./ui";

interface Input { name: string; label: string; type?: string; autoComplete: string; hint?: string; optional?: boolean }

/** Only same-site paths are followed after login, so a crafted link cannot send people elsewhere. */
export const safeNext = (n?: string | null) => (n && /^\/(?![/\\])[^\\\s\p{Cc}]*$/u.test(n) ? n : null);

export function AuthForm({ endpoint, inputs, submit, next, extra, done, footer }: { endpoint: string; inputs: Input[]; submit: string; next?: string | null; extra?: Record<string, string>; done?: string; footer?: ReactNode }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null), [finished, setFinished] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ role?: string }>(endpoint, "POST", { ...Object.fromEntries(new FormData(e.currentTarget)), ...extra });
      if (done) { setFinished(true); setBusy(false); return; }
      window.location.assign(safeNext(next) ?? (r.role === "admin" ? "/admin" : "/account")); // full load, so every page sees the new session
    } catch (x) { setError(x as ApiError); setBusy(false); }
  }
  if (finished) return <><Notice tone="ok" role="status">{done}</Notice>{footer}</>;
  return (
    <form onSubmit={send} className="grid gap-4" noValidate>
      {error && <Notice tone="bad" role="alert">{error.message}</Notice>}
      {inputs.map((i) => <Field key={i.name} label={i.optional ? `${i.label} (optional)` : i.label} hint={i.hint} error={error?.fields[i.name]}>{(p) => <input {...p} name={i.name} type={i.type ?? "text"} autoComplete={i.autoComplete} required={!i.optional} className="field" />}</Field>)}
      <button className="btn btn-main mt-1" disabled={busy}>{busy ? "One moment…" : submit}</button>
      {footer}
    </form>
  );
}
export const SwitchLink = ({ text, href, label }: { text: string; href: string; label: string }) => <p className="mt-2 text-soft">{text} <Link href={href} className="link text-ink">{label}</Link></p>;
