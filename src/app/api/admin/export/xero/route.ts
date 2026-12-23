import { attachment, route } from "@/server/http";
import { xeroCsv } from "@/server/services/reports";

const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
export const GET = route("admin", async ({ req }) => {
  const q = new URL(req.url).searchParams;
  return new Response("\ufeff" + (await xeroCsv(day(q.get("from")), day(q.get("to")))), { headers: attachment("platen-xero-invoices.csv", "text/csv; charset=utf-8") });
});
