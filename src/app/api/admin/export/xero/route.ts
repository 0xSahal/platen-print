import { attachment, route } from "@/server/http";
import { xeroCsv } from "@/server/services/reports";

export const GET = route("admin", async ({ req }) => {
  const q = new URL(req.url).searchParams;
  return new Response("\ufeff" + (await xeroCsv(q.get("from"), q.get("to"))), { headers: attachment("platen-xero-invoices.csv", "text/csv; charset=utf-8") });
});
