"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { api } from "@/lib/api";

interface Props { url: string; method?: string; data?: unknown; children: ReactNode; className?: string; /** Asks first, with this explanation. */ confirm?: { title: string; body: string; yes: string }; /** Where to go next. {id} is filled from the reply. */ go?: string; disabled?: boolean; label?: string }

/** A button that calls the API, shows any problem beside itself, then refreshes the page. */
export function Action({ url, method = "POST", data, children, className = "btn btn-line btn-sm", confirm, go, disabled, label }: Props) {
  const router = useRouter(), [busy, setBusy] = useState(false), [refreshing, start] = useTransition(), [error, setError] = useState<string | null>(null), dialog = useRef<HTMLDialogElement>(null);
  async function run() {
    dialog.current?.close(); setBusy(true); setError(null);
    try {
      const r = await api<{ id?: string; url?: string }>(url, method, data);
      if (go) { window.location.assign(go.replace("{id}", r.id ?? "").replace("{url}", r.url ?? "")); return; }
      start(() => router.refresh());
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return (
    <>
      <button type="button" aria-label={label} className={className} disabled={disabled || busy || refreshing} onClick={() => (confirm ? dialog.current?.showModal() : run())}>{busy ? "Working…" : children}</button>
      {error && <span role="alert" className="block text-sm font-bold text-bad">{error}</span>}
      {confirm && <dialog ref={dialog} className="m-auto max-w-md rounded-lg bg-sheet p-6 text-left text-ink backdrop:bg-ink/60"><h2 className="text-2xl">{confirm.title}</h2><p className="mt-3 text-base font-normal">{confirm.body}</p><div className="mt-6 flex flex-wrap gap-3"><button type="button" className="btn btn-main" onClick={run}>{confirm.yes}</button><button type="button" className="btn btn-line" onClick={() => dialog.current?.close()}>Go back</button></div></dialog>}
    </>
  );
}
