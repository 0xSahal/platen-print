import { eq, sql } from "drizzle-orm";
import { defaultSelection } from "@/engine/pricing";
import type { Selection, VariableData } from "@/engine/types";
import { hashPassword } from "../auth";
import { approveProof, createQuote, issueProof, markPaid, moveStage, requestChanges } from "../services/orders";
import { generateFiles } from "../services/files";
import { getDb, schema } from ".";
import type { Artwork, User } from "./schema";
import { CATALOGUE } from "./catalogue-data";

const { divisions, products, templates, users, orders } = schema;

/** Adds the catalogue. Existing products are left alone, so admin edits survive a second run. */
export async function seedCatalogue() {
  const db = await getDb();
  for (const [i, d] of CATALOGUE.entries()) {
    await db.insert(divisions).values({ id: d.id, name: d.name, summary: d.summary, sort: i }).onConflictDoNothing();
    for (const [j, p] of d.products.entries()) {
      const [added] = await db.insert(products).values({ id: p.id, divisionId: d.id, name: p.name, code: p.code, summary: p.summary, description: p.description, config: p.config, pricing: p.pricing, sort: i * 10 + j }).onConflictDoNothing().returning();
      if (added && p.templates.length) await db.insert(templates).values(p.templates.map((t, k) => ({ productId: p.id, name: t.name, width: t.w, height: t.h, shape: t.shape, material: t.material ?? p.config.materials[0].id, doc: t.doc, sampleRow: t.sample, sort: k * 10 + i })));
    }
  }
}

export async function seedUser(input: { email: string; name: string; company?: string; password: string; role?: "admin" | "customer" }): Promise<User> {
  const db = await getDb();
  const address = { name: input.name, line1: "Unit 4, Tannery Yard", city: "Kendal", postcode: "LA9 4AB", country: "United Kingdom" };
  const [u] = await db.insert(users).values({ email: input.email, name: input.name, company: input.company, passwordHash: await hashPassword(input.password), role: input.role ?? "customer", address }).onConflictDoNothing().returning();
  return u ?? (await db.query.users.findFirst({ where: eq(sql`lower(${users.email})`, input.email) }))!;
}

const PEOPLE = "Priya Nair,Tomasz Wilk,Ana Souza,Joel Okafor,Maisie Evans,Kwame Mensah,Rosa Lindqvist,Dev Patel,Holly Tran,Luca Moretti,Ines Duarte,Owen Pritchard".split(",");
const entries = (n: number, from: number): VariableData => ({ columns: ["Number", "Name"], rows: Array.from({ length: n }, (_, i) => [String(from + i), PEOPLE[i % PEOPLE.length].split(" ")[0].toUpperCase()]) });

type End = "quote" | "artwork" | "proof" | "production" | "completed";
/** [product, template index, quantity or rows, days ago, where it stops, reference] */
const JOBS: [string, number, number | VariableData, number, End, string][] = [
  ["labels-stickers", 0, 500, 84, "completed", "Spring coffee bags"],
  ["stamps", 0, 2, 79, "completed", "Studio address stamp"],
  ["race-numbers", 0, entries(12, 1001), 71, "completed", "Harbour 10K, wave A"],
  ["laser-cut", 0, 120, 63, "completed", "Taproom coasters"],
  ["trophies", 0, { columns: ["Award", "Name"], rows: [["Champions", "Eastgate FC"], ["Runners-up", "Millbrook Rovers"], ["Fair play", "Castle Lane"]] }, 56, "completed", "Sunday League finals"],
  ["labels-stickers", 1, 1000, 48, "completed", "Slow Burn relaunch"],
  ["mtb-boards", 0, entries(10, 1), 41, "completed", "Rootdown round 1"],
  ["labels-stickers", 2, 250, 30, "completed", "Heather honey 2026"],
  ["laser-cut", 1, 4, 23, "completed", "Studio signs"],
  ["race-numbers", 1, entries(10, 301), 12, "production", "Dusk Trail marshals"],
  ["stamps", 1, 1, 8, "production", "Maker's seal"],
  ["mtb-boards", 1, entries(8, 201), 5, "artwork", "Quarry Cup juniors"],
  ["labels-stickers", 0, 750, 3, "proof", "Coffee bags, autumn"],
  ["trophies", 1, { columns: ["Award", "Name"], rows: [["FASTEST ASCENT", "Rosa Lindqvist"], ["FIRST JUNIOR", "Dev Patel"]] }, 2, "proof", "Hill climb awards"],
  ["laser-cut", 0, 60, 1, "quote", "Coaster top-up"],
];

/** Demo jobs run through the real services, so every proof, log entry and print file is genuine output. */
export async function seedDemo(customers: User[], admin: User, onStep: (s: string) => void = () => {}) {
  const db = await getDb();
  if ((await db.select({ id: orders.id }).from(orders).limit(1)).length) return;
  for (const [i, [productId, t, data, ago, end, reference]] of JOBS.entries()) {
    const product = CATALOGUE.flatMap((d) => d.products).find((p) => p.id === productId)!, tpl = product.templates[t], user = customers[i % 3 === 1 ? 1 : 0];
    const variableData = typeof data === "number" ? null : data;
    const selection: Selection = { ...defaultSelection(product.config), shape: tpl.shape, width: tpl.w, height: tpl.h, material: tpl.material ?? product.config.materials[0].id, quantity: typeof data === "number" ? data : data.rows.length };
    const artwork: Artwork = { kind: "design", doc: structuredClone(tpl.doc) };
    const q = await createQuote(user, { productId, selection, artwork, variableData, reference });
    if (end !== "quote") {
      await markPaid(q.id, "simulated", `test_seed${i}`, q.gross);
      const v1 = (await db.query.proofs.findFirst({ where: (p, { eq: is }) => is(p.orderId, q.id) }))!;
      if (end === "artwork") await requestChanges(v1.id, { user }, "Please make the red a little darker and add the year.");
      else if (end !== "proof") {
        let current = v1;
        if (i === 0) { await requestChanges(v1.id, { user }, "Can the batch number sit slightly lower?"); current = await issueProof(q.id, { user: admin }, { message: "Batch line moved down as asked" }); }
        await approveProof(current.id, { user });
        await generateFiles(q.id);
        if (end === "completed") await moveStage(q.id, "completed", { user: admin }, "Sent by tracked courier");
      }
    }
    // Spread the history over the last three months so reports have something to show.
    const back = sql`make_interval(days => ${ago}::int)`, done = sql`make_interval(days => ${Math.max(0, ago - 3 - (i % 4))}::int)`;
    await db.execute(sql`update orders set created_at = created_at - ${back}, paid_at = paid_at - ${back}, completed_at = completed_at - ${done}, archived_at = case when ${ago}::int > 60 then now() - make_interval(days => 40) end where id = ${q.id}`);
    for (const table of ["proofs", "proof_events", "order_events", "emails"]) await db.execute(sql`update ${sql.identifier(table)} set created_at = created_at - ${back} where order_id = ${q.id}`);
    await db.execute(sql`update invoices set issued_at = issued_at - ${back} where order_id = ${q.id}`);
    onStep(`${i + 1}/${JOBS.length} ${reference}`);
  }
}
