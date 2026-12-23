import { relations, sql } from "drizzle-orm";
import { bigserial, boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { DesignDoc, Pricing, ProductConfig, Selection, VariableData } from "@/engine/types";
import type { PriceBreakdown } from "@/engine/pricing";
import { STAGES } from "@/engine/pipeline";

/**
 * Database schema. See docs/DATABASE.md for the reasoning.
 *
 * Every table has row-level security switched on with no policies. The app
 * talks to Postgres as the owner, so it is unaffected, while Supabase's public
 * REST API can read nothing even if the anon key leaks.
 */

const at = (name: string) => timestamp(name, { withTimezone: true });
/** clock_timestamp, not now(), so entries written in one transaction still sort in the order they happened. */
const created = () => at("created_at").notNull().default(sql`clock_timestamp()`);

export const roleEnum = pgEnum("role", ["customer", "admin"]);
export const userStatusEnum = pgEnum("user_status", ["active", "suspended"]);
export const stageEnum = pgEnum("stage", STAGES);
export const proofStatusEnum = pgEnum("proof_status", ["pending", "approved", "changes_requested", "superseded"]);
export const proofActionEnum = pgEnum("proof_action", ["issued", "approved", "changes_requested", "superseded", "reopened"]);
export const uploadPurposeEnum = pgEnum("upload_purpose", ["image", "artwork", "proof"]);
export const fileKindEnum = pgEnum("file_kind", ["pdf", "png", "csv", "original"]);

export interface Address { name: string; line1: string; line2?: string; city: string; postcode: string; country: string }

/** What is being printed: either a designer document or an uploaded finished file. */
export type Artwork =
  | { kind: "design"; doc: DesignDoc }
  | { kind: "upload"; uploadId: string; previewUploadId?: string };

/** Corporate accounts. Unused by the current screens; orders and users already link to it. */
export const organisations = pgTable("organisations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  vatNumber: text("vat_number"),
  createdAt: created(),
}).enableRLS();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  company: text("company"),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("customer"),
  status: userStatusEnum("status").notNull().default("active"),
  organisationId: uuid("organisation_id").references(() => organisations.id),
  address: jsonb("address").$type<Address>(),
  createdAt: created(),
}, (t) => [uniqueIndex("users_email_idx").on(sql`lower(${t.email})`)]).enableRLS();

/** Sessions store only a SHA-256 of the token, so a database leak cannot be replayed. */
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
  createdAt: created(),
}, (t) => [index("sessions_user_idx").on(t.userId)]).enableRLS();

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at("expires_at").notNull(),
  usedAt: at("used_at"),
}).enableRLS();

/** Counters for login, signup and reset attempts. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
}).enableRLS();

export const divisions = pgTable("divisions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  summary: text("summary").notNull(),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
}).enableRLS();

/** One flexible product replaces a family of SKUs: `config` holds its rules, `pricing` its rates. */
export const products = pgTable("products", {
  id: text("id").primaryKey(),
  divisionId: text("division_id").notNull().references(() => divisions.id),
  name: text("name").notNull(),
  /** Used in production file names. */
  code: text("code").notNull(),
  summary: text("summary").notNull(),
  description: text("description").notNull(),
  config: jsonb("config").$type<ProductConfig>().notNull(),
  pricing: jsonb("pricing").$type<Pricing>().notNull(),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("products_division_idx").on(t.divisionId)]).enableRLS();

/** Starting points in the designer. Elements are scaled from the template size to the customer's size. */
export const templates = pgTable("templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  productId: text("product_id").notNull().references(() => products.id),
  name: text("name").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  shape: text("shape").notNull(),
  material: text("material"),
  doc: jsonb("doc").$type<DesignDoc>().notNull(),
  sampleRow: jsonb("sample_row").$type<Record<string, string>>(),
  inGallery: boolean("in_gallery").notNull().default(true),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
}, (t) => [index("templates_product_idx").on(t.productId)]).enableRLS();

export const uploads = pgTable("uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  purpose: uploadPurposeEnum("purpose").notNull(),
  name: text("name").notNull(),
  storageKey: text("storage_key").notNull(),
  /** A browser-safe PNG. Null when a file cannot be previewed automatically. */
  previewKey: text("preview_key"),
  mime: text("mime"),
  size: integer("size"),
  meta: jsonb("meta").$type<{ pxW?: number; pxH?: number; mmW?: number; mmH?: number; pages?: number; notes?: string[] }>(),
  ready: boolean("ready").notNull().default(false),
  createdAt: created(),
}, (t) => [index("uploads_user_idx").on(t.userId)]).enableRLS();

export const designs = pgTable("designs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  productId: text("product_id").notNull().references(() => products.id),
  name: text("name").notNull(),
  selection: jsonb("selection").$type<Selection>().notNull(),
  artwork: jsonb("artwork").$type<Artwork>().notNull(),
  variableData: jsonb("variable_data").$type<VariableData>(),
  score: integer("score").notNull(),
  /** Set when the design came from an approved proof. */
  approvedOrderId: uuid("approved_order_id"),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("designs_user_idx").on(t.userId)]).enableRLS();

/** One order is one job: a single product, artwork, proof history and place in the pipeline. */
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: bigserial("seq", { mode: "number" }).notNull(),
  userId: uuid("user_id").notNull().references(() => users.id),
  organisationId: uuid("organisation_id").references(() => organisations.id),
  productId: text("product_id").notNull().references(() => products.id),
  stage: stageEnum("stage").notNull().default("quote"),
  selection: jsonb("selection").$type<Selection>().notNull(),
  artwork: jsonb("artwork").$type<Artwork>().notNull(),
  variableData: jsonb("variable_data").$type<VariableData>(),
  /** Price snapshot. Never recalculated after payment. */
  price: jsonb("price").$type<PriceBreakdown>().notNull(),
  gross: integer("gross").notNull(),
  address: jsonb("address").$type<Address>(),
  reference: text("reference"),
  reorderOf: uuid("reorder_of"),
  approvedProofId: uuid("approved_proof_id"),
  filesReadyAt: at("files_ready_at"),
  paymentProvider: text("payment_provider"),
  paymentRef: text("payment_ref"),
  paidAt: at("paid_at"),
  completedAt: at("completed_at"),
  archivedAt: at("archived_at"),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("orders_seq_idx").on(t.seq),
  index("orders_user_idx").on(t.userId, t.createdAt),
  index("orders_stage_idx").on(t.stage, t.createdAt),
  index("orders_product_idx").on(t.productId),
]).enableRLS();

/** Proof versions are immutable snapshots. A change always creates the next version. */
export const proofs = pgTable("proofs", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  version: integer("version").notNull(),
  status: proofStatusEnum("status").notNull().default("pending"),
  artwork: jsonb("artwork").$type<Artwork>().notNull(),
  variableData: jsonb("variable_data").$type<VariableData>(),
  message: text("message"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: created(),
}, (t) => [uniqueIndex("proofs_order_version_idx").on(t.orderId, t.version)]).enableRLS();

/** Append-only approval log: who did what to which version, and when. */
export const proofEvents = pgTable("proof_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  proofId: uuid("proof_id").notNull().references(() => proofs.id),
  version: integer("version").notNull(),
  action: proofActionEnum("action").notNull(),
  userId: uuid("user_id").references(() => users.id),
  /** Copied so the log still reads correctly if the account changes later. */
  actor: text("actor").notNull(),
  note: text("note"),
  ip: text("ip"),
  createdAt: created(),
}, (t) => [index("proof_events_order_idx").on(t.orderId, t.createdAt)]).enableRLS();

export const orderEvents = pgTable("order_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  fromStage: stageEnum("from_stage"),
  toStage: stageEnum("to_stage").notNull(),
  actor: text("actor").notNull(),
  note: text("note"),
  createdAt: created(),
}, (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)]).enableRLS();

export const printFiles = pgTable("print_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  proofId: uuid("proof_id").notNull().references(() => proofs.id),
  kind: fileKindEnum("kind").notNull(),
  /** Null for the whole job, or the zero-based CSV row. */
  rowIndex: integer("row_index"),
  name: text("name").notNull(),
  storageKey: text("storage_key").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("print_files_unique_idx").on(t.proofId, t.name)]).enableRLS();

export const invoices = pgTable("invoices", {
  seq: bigserial("seq", { mode: "number" }).primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  issuedAt: at("issued_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("invoices_order_idx").on(t.orderId)]).enableRLS();

/** Every email is written here first, then sent. */
export const emails = pgTable("emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  actionUrl: text("action_url"),
  status: text("status").notNull().default("queued"),
  error: text("error"),
  orderId: uuid("order_id").references(() => orders.id),
  createdAt: created(),
}, (t) => [index("emails_created_idx").on(t.createdAt)]).enableRLS();

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
}).enableRLS();

export const productRelations = relations(products, ({ one, many }) => ({
  division: one(divisions, { fields: [products.divisionId], references: [divisions.id] }),
  templates: many(templates),
}));
export const divisionRelations = relations(divisions, ({ many }) => ({ products: many(products) }));
export const templateRelations = relations(templates, ({ one }) => ({ product: one(products, { fields: [templates.productId], references: [products.id] }) }));
export const designRelations = relations(designs, ({ one }) => ({ product: one(products, { fields: [designs.productId], references: [products.id] }) }));
export const orderRelations = relations(orders, ({ one, many }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  product: one(products, { fields: [orders.productId], references: [products.id] }),
  invoice: one(invoices, { fields: [orders.id], references: [invoices.orderId] }),
  proofs: many(proofs), proofEvents: many(proofEvents), events: many(orderEvents), files: many(printFiles),
}));
export const proofRelations = relations(proofs, ({ one }) => ({ order: one(orders, { fields: [proofs.orderId], references: [orders.id] }) }));
export const proofEventRelations = relations(proofEvents, ({ one }) => ({ order: one(orders, { fields: [proofEvents.orderId], references: [orders.id] }) }));
export const orderEventRelations = relations(orderEvents, ({ one }) => ({ order: one(orders, { fields: [orderEvents.orderId], references: [orders.id] }) }));
export const printFileRelations = relations(printFiles, ({ one }) => ({ order: one(orders, { fields: [printFiles.orderId], references: [orders.id] }) }));

export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Division = typeof divisions.$inferSelect;
export type Template = typeof templates.$inferSelect;
export type Upload = typeof uploads.$inferSelect;
export type Design = typeof designs.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Proof = typeof proofs.$inferSelect;
export type PrintFile = typeof printFiles.$inferSelect;
