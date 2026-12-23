import { PDFDocument, rgb } from "pdf-lib";
import { formatMoney } from "@/engine/pricing";
import { layoutText } from "@/engine/text";
import { place, toD } from "@/engine/geometry";
import { AppError } from "../errors";
import { loadFonts } from "../fonts";
import { invoiceNo, orderNo, type getOrder } from "./orders";

/** Draws the VAT invoice. Text goes through the print engine as outlines, so any customer name works in any language our fonts cover. */
export async function invoicePdf(o: Awaited<ReturnType<typeof getOrder>>) {
  if (!o.invoice || !o.paidAt) throw new AppError(409, "The invoice is created when the order is paid");
  const pdf = await PDFDocument.create(), page = pdf.addPage([595, 842]), fonts = await loadFonts(), PT = 72 / 25.4;
  pdf.setTitle(`${invoiceNo(o.invoice.seq)} Platen`);
  const text = (s: string, x: number, y: number, pt = 10, o2: { right?: boolean; bold?: boolean; w?: number; grey?: boolean } = {}) => {
    const w = o2.w ?? 90, t = layoutText({ id: "t", type: "text", text: s, font: o2.bold ? "archivo" : "poppins", color: "#000000", align: o2.right ? "right" : "left", maxPt: pt, minPt: 3, tracking: 0, minTracking: 0, fit: true, x: 0, y: 0, w, h: pt * 0.6, rotation: 0 }, fonts[o2.bold ? "archivo" : "poppins"]!);
    page.drawSvgPath(toD(place(t.cmds, { x: o2.right ? x - w / 2 : x + w / 2, y, rotation: 0 })), { x: 0, y: 842, scale: PT, color: o2.grey ? rgb(0.35, 0.38, 0.4) : rgb(0.08, 0.09, 0.1) });
  };
  const rule = (y: number) => page.drawLine({ start: { x: 20 * PT, y: 842 - y * PT }, end: { x: 190 * PT, y: 842 - y * PT }, thickness: 0.6, color: rgb(0.75, 0.77, 0.78) });
  const money = (p: number) => formatMoney(p, o.price.currency), a = o.address, p = o.price;

  text("Platen", 20, 25, 22, { bold: true }); text("VAT invoice and receipt", 190, 25, 13, { right: true });
  text(invoiceNo(o.invoice.seq), 190, 34, 10, { right: true }); text(o.invoice.issuedAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" }), 190, 40, 9, { right: true, grey: true }); text(`Order ${orderNo(o)}`, 190, 46, 9, { right: true, grey: true });
  text("Billed to", 20, 58, 9, { grey: true });
  [o.user.company, a?.name ?? o.user.name, a?.line1, a?.line2, a && `${a.city} ${a.postcode}`, a?.country, o.user.email].filter(Boolean).forEach((l, i) => text(l!, 20, 65 + i * 5.6, 10));
  let y = 118; rule(y - 5);
  text(o.product.name, 20, y, 11, { bold: true }); text(money(p.goods), 190, y, 11, { right: true });
  const mat = o.product.config.materials.find((m) => m.id === o.selection.material)?.label ?? "";
  text(`${o.selection.quantity.toLocaleString("en-GB")} pieces, ${o.selection.width} × ${o.selection.height} mm, ${mat}`, 20, y + 6, 9, { grey: true, w: 120 }); y += 17;
  for (const [label, value] of [[`Volume discount ${p.discountPct}%`, -p.discount], ["Setup", p.setup], ["Minimum order adjustment", p.minimumTopUp], ["Delivery", p.delivery]] as const) if (value) { text(label, 20, y); text(money(value), 190, y, 10, { right: true }); y += 7; }
  rule(y); y += 7;
  text("Net", 130, y); text(money(p.net), 190, y, 10, { right: true }); y += 7;
  text(`VAT ${p.vatPct}%`, 130, y); text(money(p.vat), 190, y, 10, { right: true }); y += 9;
  text("Total paid", 130, y, 12, { bold: true }); text(money(p.gross), 190, y, 12, { right: true, bold: true }); y += 14;
  text(`Paid on ${o.paidAt.toLocaleDateString("en-GB", { timeZone: "Europe/London" })}${o.paymentProvider === "simulated" ? " by test payment. No money was taken" : " by card"}`, 20, y, 9, { grey: true, w: 150 });
  text("Demonstration project. Platen is not a registered business and this is not a tax document.", 20, 280, 8, { grey: true, w: 165 });
  return pdf.save();
}
