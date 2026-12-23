import type { Metadata } from "next";
import { TaxForm } from "@/components/tax-form";
import { requireAdmin } from "@/server/auth";
import { paymentMode } from "@/server/services/payments";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Settings" };
export default async function Settings() {
  await requireAdmin("/admin/settings");
  const on = [["Payments", { live: "Stripe, live", "stripe-test": "Stripe, test mode", simulated: "Test page. No Stripe key set" }[paymentMode()]], ["Email", process.env.RESEND_API_KEY && process.env.EMAIL_FROM ? "Resend" : "Recorded only"], ["Database", process.env.DATABASE_URL ? "Postgres" : "Built-in development database"], ["File storage", process.env.SUPABASE_URL ? "Supabase Storage" : "Local folder"]];
  return <><h1 className="mb-6 text-4xl">Settings</h1><div className="grid items-start gap-6 xl:grid-cols-2"><TaxForm initial={await getTax()} /><section className="panel"><h2 className="mb-2 text-2xl">Connected services</h2><dl>{on.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-2.5 last:border-0"><dt className="text-soft">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl></section></div></>;
}
