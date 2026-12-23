import type { Metadata } from "next";
import Link from "next/link";
import { Bar, WeekColumns } from "@/components/charts";
import { formatMoney } from "@/engine/pricing";
import { requireAdmin } from "@/server/auth";
import { report } from "@/server/services/reports";

export const metadata: Metadata = { title: "Reports" };
const PERIODS = [[30, "30 days"], [90, "90 days"], [365, "12 months"]] as const;
export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await requireAdmin("/admin/reports");
  const d = Number((await searchParams).days), days = PERIODS.find(([n]) => n === d)?.[0] ?? 90, r = await report(days), t = r.totals, top = Math.max(1, ...r.families.map((f) => f.net)), short = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), plural = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;
  return (
    <><div className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl">Reports</h1><nav aria-label="Period" className="flex gap-1">{PERIODS.map(([n, l]) => <Link key={n} href={`/admin/reports?days=${n}`} aria-current={n === days ? "page" : undefined} className={`rounded-md px-3.5 py-2 font-bold ${n === days ? "bg-ink text-white" : "hover:bg-well"}`}>{l}</Link>)}</nav></div>
      <p className="panel mb-6 text-lg leading-relaxed">In this period <b>{t.customers} {t.customers === 1 ? "customer" : "customers"}</b> paid for <b>{plural(t.orders)}</b> worth <b>{formatMoney(t.net)}</b> before VAT ({formatMoney(t.gross)} with VAT). That is <b>{t.units.toLocaleString("en-GB")} pieces</b>, with <b>{t.completed}</b> of the orders completed{t.orders ? <> and an average order of <b>{formatMoney(Math.round(t.net / t.orders))}</b></> : null}.</p>
      <section className="panel mb-6"><h2 className="mb-4 text-2xl">Revenue by week, before VAT</h2><WeekColumns data={r.weekly.map((w) => ({ label: short(w.week), value: w.net, text: formatMoney(w.net), sub: plural(w.orders) }))} /></section>
      <section className="panel mb-6 overflow-x-auto"><h2 className="mb-2 text-2xl">Throughput by product family</h2><table className="table"><caption className="sr-only">Throughput by product family</caption><thead><tr><th>Family</th><th className="w-1/3">Revenue before VAT</th><th>Orders</th><th>Pieces</th><th>Completed</th><th>Average days to finish</th></tr></thead><tbody>{r.families.map((f) => <tr key={f.id}><td className="font-bold">{f.name}</td><td><span className="mb-1 block">{formatMoney(f.net)}</span><Bar pct={(f.net / top) * 100} /></td><td>{f.orders}</td><td>{f.units.toLocaleString("en-GB")}</td><td>{f.completed}</td><td>{f.days ?? "–"}</td></tr>)}</tbody></table></section>
      <section className="panel"><h2 className="text-2xl">Xero export</h2><p className="mb-4 mt-2 max-w-prose">Downloads paid orders as a CSV in the layout of Xero&apos;s sales invoice import. Leave the dates empty for everything.</p><form action="/api/admin/export/xero" className="flex flex-wrap items-end gap-3"><label><span className="label">From</span><input type="date" name="from" className="field" /></label><label><span className="label">To</span><input type="date" name="to" className="field" /></label><button className="btn btn-main">Download CSV</button></form></section></>
  );
}
