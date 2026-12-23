import { sql } from "drizzle-orm";
import Papa from "papaparse";
import { getDb } from "../db";
import { dayParam, nextDay } from "../dates";
import { invoiceNo, orderNo } from "./orders";
import { csvSafe } from "./files";

const rowsOf = <T>(r: unknown): T[] => (Array.isArray(r) ? r : (r as { rows: T[] }).rows);
const query = async <T>(q: ReturnType<typeof sql>) => rowsOf<T>(await (await getDb()).execute(q));

export async function report(days: number) {
  const since = sql`now() - make_interval(days => ${days}::int)`;
  const [totals, families, weekly, stages, products] = await Promise.all([
    query<{ orders: number; gross: number; net: number; units: number; completed: number; customers: number }>(sql`
      select count(*)::int as orders, coalesce(sum(gross),0)::int as gross, coalesce(sum((price->>'net')::int),0)::int as net,
        coalesce(sum((selection->>'quantity')::int),0)::int as units, count(completed_at)::int as completed, count(distinct user_id)::int as customers
      from orders where paid_at >= ${since}`),
    query<{ id: string; name: string; orders: number; net: number; units: number; completed: number; days: number | null }>(sql`
      select d.id, d.name, count(o.id)::int as orders, coalesce(sum((o.price->>'net')::int),0)::int as net,
        coalesce(sum((o.selection->>'quantity')::int),0)::int as units, count(o.completed_at)::int as completed,
        round((avg(extract(epoch from o.completed_at - o.paid_at))/86400)::numeric,1)::float as days
      from divisions d left join products p on p.division_id = d.id left join orders o on o.product_id = p.id and o.paid_at >= ${since}
      group by d.id, d.name, d.sort order by d.sort`),
    query<{ week: string; net: number; orders: number }>(sql`
      select to_char(w, 'YYYY-MM-DD') as week, coalesce(sum((o.price->>'net')::int),0)::int as net, count(o.id)::int as orders
      from generate_series(date_trunc('week', ${since}), date_trunc('week', now()), interval '1 week') w
      left join orders o on date_trunc('week', o.paid_at) = w group by w order by w`),
    query<{ stage: string; n: number }>(sql`select stage::text as stage, count(*)::int as n from orders where archived_at is null group by stage`),
    query<{ name: string; orders: number; net: number }>(sql`
      select p.name, count(o.id)::int as orders, coalesce(sum((o.price->>'net')::int),0)::int as net from orders o join products p on p.id = o.product_id
      where o.paid_at >= ${since} group by p.name order by net desc`),
  ]);
  return { totals: totals[0], families, weekly, stages: Object.fromEntries(stages.map((s) => [s.stage, s.n])) as Record<string, number>, products };
}

/** Column names follow Xero's sales invoice import template, so the file loads without editing. */
export async function xeroCsv(fromDay?: string | null, toDay?: string | null) {
  const from = dayParam(fromDay), to = dayParam(toDay);
  const orders = await (await getDb()).query.orders.findMany({
    where: (o, { and, isNotNull, gte, lt }) => and(isNotNull(o.paidAt), from ? gte(o.paidAt, from) : undefined, to ? lt(o.paidAt, nextDay(to)) : undefined),
    orderBy: (o, { asc }) => asc(o.paidAt), with: { user: true, product: true, invoice: true },
  });
  const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const money = (p: number) => (p / 100).toFixed(2);
  const lines = orders.flatMap((o) => {
    const base = {
      "*ContactName": o.user.company || o.user.name, EmailAddress: o.user.email, POAddressLine1: o.address?.line1 ?? "", POCity: o.address?.city ?? "", POPostalCode: o.address?.postcode ?? "", POCountry: o.address?.country ?? "",
      "*InvoiceNumber": o.invoice ? invoiceNo(o.invoice.seq) : "", Reference: orderNo(o), "*InvoiceDate": day(o.paidAt!), "*DueDate": day(o.paidAt!),
    };
    const tail = { "*AccountCode": "200", "*TaxType": o.price.vatPct === 20 ? "20% (VAT on Income)" : `${o.price.vatPct}%`, Currency: o.price.currency };
    const item = { ...base, InventoryItemCode: o.product.code, "*Description": `${o.selection.quantity} × ${o.product.name}`, "*Quantity": 1, "*UnitAmount": money(o.price.net - o.price.delivery), ...tail };
    return o.price.delivery ? [item, { ...base, InventoryItemCode: "DELIVERY", "*Description": "Delivery", "*Quantity": 1, "*UnitAmount": money(o.price.delivery), ...tail }] : [item];
  });
  // Customers type most of these values, so none may reach a spreadsheet as a formula.
  return Papa.unparse(lines.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? csvSafe(v) : v]))));
}
