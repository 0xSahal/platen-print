/** Production file naming: OrderID_ProductType_Date_Output, grouped in one directory per order. */
const clean = (s: string) => s.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").replace(/^-|-$/g, "");

export function outputName(o: { order: string; product: string; date: Date; output: string; ext: string }) {
  const date = o.date.toISOString().slice(0, 10).replaceAll("-", "");
  return `${clean(o.order)}_${clean(o.product)}_${date}_${clean(o.output)}.${o.ext}`;
}

export const orderDirectory = (order: string, version: number) => `orders/${clean(order)}/v${version}`;
export const rowLabel = (index: number, hint: string) => `Row-${String(index + 1).padStart(4, "0")}${clean(hint) ? `-${clean(clean(hint).slice(0, 30))}` : ""}`;
