import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import type { User } from "../db/schema";
import { AppError } from "../errors";
import { siteUrl } from "../http";
import { getOrder, markPaid, orderNo } from "./orders";

/**
 * Stripe Checkout when a key is present, so card details never touch our server.
 * Without a key, a clearly labelled test payment page stands in for it.
 */
const key = () => process.env.STRIPE_SECRET_KEY;
const stripe = () => new Stripe(key()!);
export const paymentMode = () => (key() ? (key()!.startsWith("sk_live") ? "live" : "stripe-test") : "simulated") as "live" | "stripe-test" | "simulated";

/**
 * Closes any Stripe page still open for a quote, before it is paid again, re-priced or deleted: an open page could
 * otherwise take money at an old price, or for an order that no longer exists. Returns true if it was already paid.
 */
export async function closePayment(user: User, orderId: string): Promise<boolean> {
  const o = await getOrder(orderId, user);
  if (o.paidAt || !key() || !o.paymentRef?.startsWith("cs_")) return false;
  const old = await stripe().checkout.sessions.retrieve(o.paymentRef).catch(() => null);
  // Paid a moment ago in another tab, before the webhook landed: record it, never charge twice.
  if (old?.status === "complete") { await confirmStripe(old.id); return true; }
  // If this fails because it was paid this very second, stop here instead of carrying on.
  if (old?.status === "open") await stripe().checkout.sessions.expire(old.id);
  return false;
}

export async function startPayment(user: User, orderId: string): Promise<string> {
  const o = await getOrder(orderId, user);
  if (o.paidAt) return `/account/orders/${o.id}`;
  if (!o.address) throw new AppError(422, "Add a delivery address first");
  if (!key()) return `/pay/${o.id}`;
  if (await closePayment(user, o.id)) return `/account/orders/${o.id}?paid=1`;
  const s = await stripe().checkout.sessions.create({
    // Charge exactly what the quote and invoice say. Stripe would otherwise offer a converted local price with a fee on top.
    adaptive_pricing: { enabled: false },
    mode: "payment", customer_email: user.email, client_reference_id: o.id, metadata: { orderId: o.id },
    line_items: [{ quantity: 1, price_data: { currency: o.price.currency.toLowerCase(), unit_amount: o.gross, product_data: { name: `${orderNo(o)}: ${o.selection.quantity.toLocaleString("en-GB")} × ${o.product.name}`, description: `Includes ${o.price.vatPct}% VAT and delivery` } } }],
    success_url: `${siteUrl()}/api/payments/return?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${siteUrl()}/checkout/${o.id}?cancelled=1`,
  });
  await (await getDb()).update(schema.orders).set({ paymentRef: s.id }).where(eq(schema.orders.id, o.id));
  return s.url!;
}

/** Used by both the redirect and the webhook. Asks Stripe for the truth instead of trusting the URL. */
export async function confirmStripe(sessionId: string) {
  if (!sessionId.startsWith("cs_")) throw new AppError(400, "Unknown payment");
  const s = await stripe().checkout.sessions.retrieve(sessionId).catch((e) => { throw e?.code === "resource_missing" ? new AppError(404, "Unknown payment") : e; });
  const orderId = s.metadata?.orderId;
  if (!orderId) throw new AppError(400, "Unknown payment");
  if (s.payment_status === "paid") await markPaid(orderId, "stripe", String(s.payment_intent ?? s.id), s.amount_total ?? 0);
  return orderId;
}

export async function handleWebhook(raw: string, signature: string) {
  let event: Stripe.Event;
  try { event = stripe().webhooks.constructEvent(raw, signature, process.env.STRIPE_WEBHOOK_SECRET ?? ""); } catch { throw new AppError(400, "Bad signature"); }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") return confirmStripe((event.data.object as Stripe.Checkout.Session).id);
}

export async function simulatePayment(user: User, orderId: string) {
  if (key()) throw new AppError(409, "Test payments are off because Stripe is connected");
  const o = await getOrder(orderId, user);
  if (!o.address) throw new AppError(422, "Add a delivery address first");
  await markPaid(o.id, "simulated", `test_${crypto.randomUUID().slice(0, 8)}`, o.gross);
}
