import { file, idParam, route } from "@/server/http";
import { invoicePdf } from "@/server/services/invoice";
import { getOrder, invoiceNo } from "@/server/services/orders";

export const GET = route<{ id: string }>("user", async ({ params, user }) => {
  const o = await getOrder(idParam(params), user);
  return file(await invoicePdf(o), "application/pdf", `${invoiceNo(o.invoice?.seq ?? 0)}.pdf`);
});
