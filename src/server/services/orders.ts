import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { calculatePrice, formatMoney } from "@/engine/pricing";
import { blockedReason, STAGE_INFO, type Stage } from "@/engine/pipeline";
import type { Selection, VariableData } from "@/engine/types";
import { getDb, schema, type Db } from "../db";
import type { Address, Artwork, Order, User } from "../db/schema";
import { dayParam, nextDay } from "../dates";
import { AppError, notFound } from "../errors";
import { checkArtwork } from "./artwork";
import { getProduct } from "./catalogue";
import { emailAdmins, sendEmail } from "./email";
import { getTax } from "./settings";
import { assertUploads } from "./uploads";

const { orders, proofs, proofEvents, orderEvents, designs, invoices } = schema;
export const orderNo = (o: { seq: number }) => `PL-${1000 + o.seq}`;
export const invoiceNo = (seq: number) => `INV-${String(seq).padStart(5, "0")}`;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface Actor { user: User; ip?: string }

const log = (tx: Tx, orderId: string, from: Stage | null, to: Stage, actor: string, note?: string) =>
  tx.insert(orderEvents).values({ orderId, fromStage: from, toStage: to, actor, note });

/** Loads an order for its owner (or staff). A stranger gets "not found", never "forbidden". */
export async function getOrder(id: string, user: User) {
  const o = await (await getDb()).query.orders.findFirst({
    where: user.role === "admin" ? eq(orders.id, id) : and(eq(orders.id, id), eq(orders.userId, user.id)),
    with: {
      product: { with: { division: true } }, user: { columns: { passwordHash: false } }, invoice: true,
      proofs: { orderBy: desc(proofs.version) }, proofEvents: { orderBy: desc(proofEvents.createdAt) }, events: { orderBy: desc(orderEvents.createdAt) },
    },
  });
  if (!o) throw notFound("That order");
  return o;
}

/** Takes a row lock, so two people acting on one job are handled one after the other. */
async function lock(tx: Tx, id: string): Promise<Order> {
  const [o] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
  if (!o) throw notFound("That order");
  return o;
}

/* ---------------------------------------------------------------- quotes */

export interface QuoteInput { productId: string; selection: Selection; artwork: Artwork; variableData: VariableData | null; reference?: string }

export async function createQuote(user: User, input: QuoteInput, reorderOf?: string) {
  const product = await getProduct(input.productId);
  const c = await checkArtwork(user, product, input.selection, input.artwork, input.variableData);
  const price = calculatePrice(product.config, product.pricing, c.selection, await getTax());
  return (await getDb()).transaction(async (tx) => {
    const [o] = await tx.insert(orders).values({
      userId: user.id, organisationId: user.organisationId, productId: product.id, selection: c.selection, artwork: c.artwork,
      variableData: c.variableData, price, gross: price.gross, address: user.address, reference: input.reference, reorderOf,
    }).returning();
    await log(tx, o.id, null, "quote", user.name, reorderOf ? "Reordered from an approved job" : undefined);
    return o;
  });
}

/** Updates an unpaid quote and re-prices it at today's rates. */
export async function updateQuote(user: User, id: string, patch: { quantity?: number; address?: Address; reference?: string }) {
  const o = await getOrder(id, user);
  if (o.stage !== "quote") throw new AppError(409, "This order has already been paid");
  const selection = { ...o.selection, quantity: o.variableData ? o.variableData.rows.length : patch.quantity ?? o.selection.quantity };
  const { min, max } = o.product.config.quantity;
  if (!Number.isInteger(selection.quantity) || selection.quantity < min || selection.quantity > max) throw new AppError(422, `Quantity must be from ${min} to ${max.toLocaleString("en-GB")}`, { quantity: "Out of range" });
  const price = calculatePrice(o.product.config, o.product.pricing, selection, await getTax());
  const [row] = await (await getDb()).update(orders).set({ selection, price, gross: price.gross, address: patch.address ?? o.address, reference: patch.reference ?? o.reference, updatedAt: new Date() })
    .where(and(eq(orders.id, id), isNull(orders.paidAt))).returning();
  if (!row) throw new AppError(409, "This order has already been paid");
  return row;
}

export async function deleteQuote(user: User, id: string) {
  const o = await getOrder(id, user);
  if (o.stage !== "quote" || o.userId !== user.id) throw new AppError(409, "Only unpaid quotes can be deleted");
  await (await getDb()).transaction(async (tx) => {
    if ((await lock(tx, id)).paidAt) throw new AppError(409, "This order has already been paid");
    await tx.delete(orderEvents).where(eq(orderEvents.orderId, id));
    await tx.delete(orders).where(eq(orders.id, id));
  });
}

/** One-click reorder: a new quote from the exact version the customer approved, at today's price. */
export async function reorder(user: User, id: string) {
  const o = await getOrder(id, user);
  const approved = o.proofs.find((p) => p.id === o.approvedProofId);
  if (!approved) throw new AppError(409, "Only jobs with an approved proof can be reordered");
  if (!o.product.active) throw new AppError(409, "We no longer offer this product. Contact us about a replacement");
  return createQuote(user, { productId: o.productId, selection: o.selection, artwork: approved.artwork, variableData: approved.variableData, reference: o.reference ?? undefined }, o.id);
}

/* --------------------------------------------------------------- payment */

/**
 * Records a payment. Safe to call twice (Stripe may deliver the webhook and the
 * browser redirect at the same moment): only the first call does anything.
 */
export async function markPaid(id: string, provider: string, ref: string, amount: number) {
  const db = await getDb();
  const paid = await db.transaction(async (tx) => {
    const o = await lock(tx, id);
    if (o.paidAt) return null;
    const short = amount !== o.gross ? `Paid ${formatMoney(amount)} but the order total is ${formatMoney(o.gross)}. Check before production` : undefined;
    await tx.update(orders).set({ paidAt: new Date(), paymentProvider: provider, paymentRef: ref, stage: "order", archivedAt: null, updatedAt: new Date() }).where(eq(orders.id, id));
    await tx.insert(invoices).values({ orderId: id }).onConflictDoNothing();
    await log(tx, id, "quote", "order", "Payment", short ?? `${formatMoney(amount, o.price.currency)} received`);
    return o;
  });
  if (!paid) return false;

  const o = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { user: true, product: true } });
  const no = orderNo(o!);
  await sendEmail({ to: o!.user.email, orderId: id, subject: `Order ${no} confirmed`, lines: [`Thanks ${o!.user.name}. We have your payment of ${formatMoney(amount, o!.price.currency)} for ${o!.selection.quantity.toLocaleString("en-GB")} × ${o!.product.name}.`, "Nothing is printed until you approve a proof."], action: { label: "View your order", path: `/account/orders/${id}` } });

  if (o!.reorderOf) {
    // Same artwork, already signed off: carry the approval over and go straight to production.
    const v = await issueProof(id, { user: o!.user }, { message: "Carried over from the job you approved before", silent: true });
    await approveProof(v.id, { user: o!.user }, "Approved artwork reused without changes");
  } else if (o!.artwork.kind === "design") {
    await issueProof(id, { user: o!.user }, { system: true });
  } else {
    await db.transaction(async (tx) => { await tx.update(orders).set({ stage: "artwork" }).where(eq(orders.id, id)); await log(tx, id, "order", "artwork", "System", "Uploaded file needs a pre-press check"); });
    await emailAdmins({ orderId: id, subject: `${no}: uploaded artwork to check`, lines: [`${o!.user.name} paid for ${o!.product.name} with a finished file. Check it and send the proof.`], action: { label: "Open the job", path: `/admin/orders/${id}` } });
  }
  return true;
}

/* ---------------------------------------------------------------- proofs */

interface IssueOptions { artwork?: Artwork; variableData?: VariableData | null; message?: string; system?: boolean; silent?: boolean }

/** Creates the next proof version. Earlier versions are kept exactly as they were. */
export async function issueProof(orderId: string, by: Actor, opt: IssueOptions = {}) {
  const order = await getOrder(orderId, by.user);
  let artwork = opt.artwork ?? order.proofs[0]?.artwork ?? order.artwork;
  let variableData = opt.variableData !== undefined ? opt.variableData : order.proofs[0] ? order.proofs[0].variableData : order.variableData;
  if (opt.artwork) {
    const c = await checkArtwork(by.user, order.product, order.selection, opt.artwork, variableData);
    if (c.selection.quantity !== order.selection.quantity) throw new AppError(422, `This order is for ${order.selection.quantity} pieces, so the list must have ${order.selection.quantity} rows`);
    ({ artwork, variableData } = c);
  }
  if (artwork.kind === "upload") {
    const [u] = await assertUploads(by.user, [artwork.previewUploadId ?? artwork.uploadId]);
    if (!u.previewKey) throw new AppError(422, "This file has no preview. Attach a PDF or PNG proof first");
  }
  const actor = opt.system ? "System" : by.user.name;
  const proof = await (await getDb()).transaction(async (tx) => {
    const o = await lock(tx, orderId);
    if (!o.paidAt) throw new AppError(409, "The order has not been paid yet");
    if (o.stage === "production" || o.stage === "completed") throw new AppError(409, "The proof is already approved, so the artwork is locked");
    const all = await tx.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(desc(proofs.version));
    for (const old of all.filter((p) => p.status === "pending")) {
      await tx.update(proofs).set({ status: "superseded" }).where(eq(proofs.id, old.id));
      await tx.insert(proofEvents).values({ orderId, proofId: old.id, version: old.version, action: "superseded", userId: by.user.id, actor, ip: by.ip });
    }
    const version = (all[0]?.version ?? 0) + 1;
    const [p] = await tx.insert(proofs).values({ orderId, version, artwork, variableData, message: opt.message, createdBy: by.user.id }).returning();
    await tx.insert(proofEvents).values({ orderId, proofId: p.id, version, action: "issued", userId: by.user.id, actor, note: opt.message, ip: by.ip });
    await tx.update(orders).set({ stage: "proof", approvedProofId: null, filesReadyAt: null, updatedAt: new Date() }).where(eq(orders.id, orderId));
    if (o.stage !== "proof") await log(tx, orderId, o.stage, "proof", actor, `Proof v${version} issued`);
    return p;
  });
  if (!opt.silent) await sendEmail({ to: order.user.email, orderId, subject: `Proof v${proof.version} is ready for ${orderNo(order)}`, lines: [`Please check proof v${proof.version} of your ${order.product.name}.`, ...(opt.message ? [`Note: ${opt.message}`] : []), "Approve it to start production, or ask for changes."], action: { label: "Review the proof", path: `/account/orders/${orderId}` } });
  return proof;
}

async function pendingProof(tx: Tx, proofId: string, user: User) {
  const [p] = await tx.select().from(proofs).where(eq(proofs.id, proofId));
  if (!p) throw notFound("That proof");
  const o = await lock(tx, p.orderId);
  // Only the customer can sign off their own artwork, staff included.
  if (o.userId !== user.id) throw notFound("That proof");
  const [fresh] = await tx.select().from(proofs).where(eq(proofs.id, proofId));
  if (fresh.status !== "pending") throw new AppError(409, `Proof v${p.version} is no longer waiting for approval. Refresh to see the latest version`);
  return { p: fresh, o };
}

/** The approval gate. This is the only place that unlocks print-ready files. */
export async function approveProof(proofId: string, by: Actor, note?: string) {
  const order = await (await getDb()).transaction(async (tx) => {
    const { p, o } = await pendingProof(tx, proofId, by.user);
    await tx.update(proofs).set({ status: "approved" }).where(eq(proofs.id, p.id));
    await tx.insert(proofEvents).values({ orderId: o.id, proofId: p.id, version: p.version, action: "approved", userId: by.user.id, actor: `${by.user.name} <${by.user.email}>`, note, ip: by.ip });
    await tx.update(orders).set({ approvedProofId: p.id, filesReadyAt: null, stage: "production", updatedAt: new Date() }).where(eq(orders.id, o.id));
    await log(tx, o.id, o.stage, "production", by.user.name, `Proof v${p.version} approved`);
    if (!o.reorderOf) {
      const name = o.reference || `${orderNo(o)} artwork`;
      await tx.insert(designs).values({ userId: o.userId, productId: o.productId, name, selection: o.selection, artwork: p.artwork, variableData: p.variableData, score: 100, approvedOrderId: o.id });
    }
    return o;
  });
  await emailAdmins({ orderId: order.id, subject: `${orderNo(order)} approved for production`, lines: ["The customer approved the proof. Print files are being generated."], action: { label: "Open the job", path: `/admin/orders/${order.id}` } });
  return order.id;
}

export async function requestChanges(proofId: string, by: Actor, note: string) {
  const order = await (await getDb()).transaction(async (tx) => {
    const { p, o } = await pendingProof(tx, proofId, by.user);
    await tx.update(proofs).set({ status: "changes_requested" }).where(eq(proofs.id, p.id));
    await tx.insert(proofEvents).values({ orderId: o.id, proofId: p.id, version: p.version, action: "changes_requested", userId: by.user.id, actor: `${by.user.name} <${by.user.email}>`, note, ip: by.ip });
    await tx.update(orders).set({ stage: "artwork", updatedAt: new Date() }).where(eq(orders.id, o.id));
    await log(tx, o.id, o.stage, "artwork", by.user.name, `Changes requested on v${p.version}`);
    return o;
  });
  await emailAdmins({ orderId: order.id, subject: `${orderNo(order)}: changes requested`, lines: [note], action: { label: "Open the job", path: `/admin/orders/${order.id}` } });
}

/* -------------------------------------------------------------- pipeline */

export async function moveStage(orderId: string, to: Stage, by: Actor, note?: string) {
  const done = await (await getDb()).transaction(async (tx) => {
    const o = await lock(tx, orderId);
    const [latest] = await tx.select().from(proofs).where(eq(proofs.orderId, orderId)).orderBy(desc(proofs.version)).limit(1);
    const reason = blockedReason(o.stage, to, { paid: Boolean(o.paidAt), proofPending: latest?.status === "pending", proofApproved: Boolean(o.approvedProofId), filesReady: Boolean(o.filesReadyAt) });
    if (reason) throw new AppError(409, reason);
    const patch: Partial<Order> = { stage: to, updatedAt: new Date() };
    if (to === "completed") patch.completedAt = new Date();
    if (to === "artwork" && latest && (latest.status === "approved" || latest.status === "pending")) {
      // Re-opening artwork withdraws the approval and locks the print files again.
      Object.assign(patch, { approvedProofId: null, filesReadyAt: null });
      await tx.update(proofs).set({ status: "superseded" }).where(eq(proofs.id, latest.id));
      await tx.insert(proofEvents).values({ orderId, proofId: latest.id, version: latest.version, action: "reopened", userId: by.user.id, actor: by.user.name, note, ip: by.ip });
    }
    await tx.update(orders).set(patch).where(eq(orders.id, orderId));
    await log(tx, orderId, o.stage, to, by.user.name, note);
    return o;
  });
  const o = await getOrder(orderId, by.user), info = STAGE_INFO[to];
  if (done.stage !== to) await sendEmail({ to: o.user.email, orderId, subject: to === "completed" ? `${orderNo(o)} is complete` : `${orderNo(o)}: ${info.label}`, lines: [`${info.customer}.`, ...(note ? [note] : [])], action: { label: "View your order", path: `/account/orders/${orderId}` } });
}

export async function setArchived(orderId: string, archived: boolean) {
  const [o] = await (await getDb()).update(orders).set({ archivedAt: archived ? new Date() : null }).where(and(eq(orders.id, orderId), inArray(orders.stage, ["completed", "quote"]))).returning();
  if (!o) throw new AppError(409, "Only completed jobs can be archived");
}

export const listMyOrders = async (user: User) => (await getDb()).query.orders.findMany({ where: eq(orders.userId, user.id), orderBy: desc(orders.createdAt), with: { product: true, proofs: { orderBy: desc(proofs.version), limit: 1 }, invoice: true } });

export interface JobFilter { stage?: string; q?: string; product?: string; from?: string; to?: string; archived?: boolean; page?: number }
export const PAGE_SIZE = 25;

/** The searchable job database. */
export async function searchJobs(f: JobFilter) {
  const db = await getDb(), { users, products } = schema, conds = [f.archived ? sql`${orders.archivedAt} is not null` : isNull(orders.archivedAt)];
  if (f.stage) conds.push(sql`${orders.stage}::text = ${f.stage}`);
  if (f.product) conds.push(sql`(${orders.productId} = ${f.product} or ${products.divisionId} = ${f.product})`);
  const from = dayParam(f.from), to = dayParam(f.to);
  if (from) conds.push(sql`${orders.createdAt} >= ${from.toISOString()}::timestamptz`);
  if (to) conds.push(sql`${orders.createdAt} < ${nextDay(to).toISOString()}::timestamptz`);
  if (f.q?.trim()) {
    const like = `%${f.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
    conds.push(sql`(${users.name} ilike ${like} or ${users.email} ilike ${like} or ${users.company} ilike ${like} or ${orders.reference} ilike ${like} or ('PL-' || (1000 + ${orders.seq})) ilike ${like})`);
  }
  const where = and(...conds), asked = Math.min(1e6, Math.max(1, Math.trunc(f.page ?? 1) || 1));
  const base = () => db.select({ order: orders, user: { name: users.name, email: users.email, company: users.company }, product: { name: products.name } }).from(orders).innerJoin(users, eq(users.id, orders.userId)).innerJoin(products, eq(products.id, orders.productId)).where(where);
  const pageOf = (p: number) => base().orderBy(desc(orders.createdAt)).limit(PAGE_SIZE).offset((p - 1) * PAGE_SIZE);
  const [rows, [{ n }]] = await Promise.all([
    pageOf(asked),
    db.select({ n: sql<number>`count(*)::int` }).from(orders).innerJoin(users, eq(users.id, orders.userId)).innerJoin(products, eq(products.id, orders.productId)).where(where),
  ]);
  const pages = Math.max(1, Math.ceil(n / PAGE_SIZE));
  // An old link, or jobs archived since: show the last page instead of an empty one.
  return asked > pages ? { rows: await pageOf(pages), total: n, page: pages, pages } : { rows, total: n, page: asked, pages };
}
