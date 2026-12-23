import { beforeAll, describe, expect, it } from "vitest";
import { calculatePrice, defaultSelection, DEFAULT_TAX, tierFor, validateSelection } from "@/engine/pricing";
import { clampBox, overhang, safeEdges, TOLERANCE } from "@/engine/geometry";
import { layoutText, type FontMap } from "@/engine/text";
import { contrast, preflight, preflightMerge, rowsToRecords } from "@/engine/preflight";
import { fitDoc, pieceFor } from "@/engine/render";
import { outputName, rowLabel } from "@/engine/naming";
import { blockedReason } from "@/engine/pipeline";
import { designDocSchema, productConfigSchema, SHAPE_IDS, type TextElement } from "@/engine/types";
import { CATALOGUE } from "@/server/db/catalogue-data";
import { loadFonts } from "@/server/fonts";

const products = CATALOGUE.flatMap((d) => d.products);
const product = (id: string) => products.find((p) => p.id === id)!;
let fonts: FontMap;
beforeAll(async () => { fonts = await loadFonts(); });

describe("pricing", () => {
  const { config, pricing } = product("race-numbers");
  const at = (quantity: number) => calculatePrice(config, pricing, { ...defaultSelection(config), quantity }, DEFAULT_TAX);

  it("matches a price worked out by hand", () => {
    // 21.0 x 18.0 cm = 378 cm2 x 1.15 + 170 = 604.7 -> 605 mills. 99 x 605 = 59.895 -> 5990p
    expect(at(99)).toMatchObject({ unitMills: 605, goods: 5990, discount: 0, setup: 1500, delivery: 650, net: 8140, vat: 1628, gross: 9768 });
  });
  it("applies the volume discount exactly at the floor", () => {
    expect(at(99).discountPct).toBe(0);
    expect(at(100)).toMatchObject({ discountPct: 10, goods: 6050, discount: 605 });
    expect(at(249).discountPct).toBe(10);
    expect(at(250).discountPct).toBe(18);
    expect(at(5000).nextTier).toBeNull();
  });
  it("does not depend on tier order", () => expect(tierFor({ ...pricing, tiers: [...pricing.tiers].reverse() }, 300).current?.pct).toBe(18));
  it("tops up to the minimum and drops delivery on large orders", () => {
    const s = product("labels-stickers"), p = calculatePrice(s.config, s.pricing, { ...defaultSelection(s.config), width: 20, height: 20, quantity: 25 }, DEFAULT_TAX);
    expect(p.goods - p.discount + p.setup + p.minimumTopUp).toBe(s.pricing.minimum);
    expect(at(1000).delivery).toBe(0);
  });
  it("always adds up", () => {
    for (const p of products) for (let q = p.config.quantity.min; q < 400; q += 7) {
      const b = calculatePrice(p.config, p.pricing, { ...defaultSelection(p.config), quantity: q }, DEFAULT_TAX);
      expect(b.goods - b.discount + b.setup + b.minimumTopUp + b.delivery).toBe(b.net);
      expect(b.net + b.vat).toBe(b.gross);
      expect(Object.values(b).every((v) => typeof v !== "number" || Number.isFinite(v))).toBe(true);
    }
  });
  it("rejects impossible selections", () => {
    const s = defaultSelection(config);
    expect(validateSelection(config, s)).toEqual({});
    expect(validateSelection(config, { ...s, width: 9999, quantity: 1.5, material: "gold", options: {} })).toMatchObject({ width: expect.any(String), quantity: expect.any(String), material: expect.any(String), pins: expect.any(String) });
    expect(validateSelection(config, { ...s, width: NaN })).toHaveProperty("width");
  });
});

describe("print area", () => {
  it("pulls any box back inside every shape, at any angle", () => {
    for (const shape of SHAPE_IDS) for (const rotation of [0, 17, 45, 90, 200]) for (const [x, y] of [[-50, -50], [500, 20], [100, 400], [0, 0]]) {
      const edges = safeEdges(shape, 200, 160, 6);
      const b = clampBox({ x, y, w: 90, h: 40, rotation }, edges, [100, 80]);
      expect(overhang(b, edges)).toBeLessThanOrEqual(TOLERANCE);
    }
  });
  it("shrinks a box that is too big to move inside", () => {
    const edges = safeEdges("ellipse", 60, 60, 2), b = clampBox({ x: 30, y: 30, w: 300, h: 300, rotation: 0 }, edges, [30, 30]);
    expect(overhang(b, edges)).toBeLessThanOrEqual(TOLERANCE);
    expect(b.w).toBeGreaterThan(30);
  });
});

describe("text fitting", () => {
  const el: TextElement = { id: "a", type: "text", text: "{{name}}", font: "anton", color: "#000000", align: "center", maxPt: 60, minPt: 14, tracking: 40, minTracking: -20, fit: true, x: 50, y: 50, w: 80, h: 20, rotation: 0 };
  const run = (name: string) => layoutText(el, fonts.anton!, { name });
  it("tightens tracking before reducing size, then stops at the floor", () => {
    const wide = { ...el, h: 60 };
    const go = (name: string) => layoutText(wide, fonts.anton!, { name });
    expect(go("AB")).toMatchObject({ pt: 60, tracking: 40, shrunk: false });
    const sizes = ["ABCDEFG", "ABCDEFGH", "ABCDEFGHI", "ABCDEFGHIJKLMNOP"].map(go);
    expect(sizes.some((s) => s.tracking < 40 && s.pt === 60)).toBe(true);
    expect(sizes[3]).toMatchObject({ tracking: -20, overflow: false });
    expect(sizes[3].pt).toBeLessThan(60);
    expect(go("X".repeat(150))).toMatchObject({ pt: 14, overflow: true });
  });
  it("draws inside the box it reports", () => {
    const t = run("Maximiliana Featherstone"), xs = t.cmds.flatMap((c) => c.p.map((p) => p[0]));
    expect(t.overflow).toBe(false);
    expect(Math.max(...xs)).toBeLessThanOrEqual(40.6);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-40.6);
  });
  it("supports accents and reports missing characters", () => {
    expect(run("Łukasz É").missing).toEqual([]);
    expect(run("山").missing).toEqual(["山"]);
  });
});

describe("templates", () => {
  it("every product config and template is valid and print-ready", () => {
    for (const p of products) {
      productConfigSchema.parse(p.config);
      for (const t of p.templates) {
        const doc = designDocSchema.parse(t.doc), material = t.material ?? p.config.materials[0].id;
        const issues = preflight(doc, pieceFor(p.config, { shape: t.shape, width: t.w, height: t.h, material }), p.config, fonts, t.sample);
        expect(issues, `${p.id} / ${t.name}`).toEqual([]);
      }
    }
  });
  it("stay inside the print area when resized to any preset", () => {
    for (const p of products) for (const t of p.templates) for (const s of p.config.presets) for (const shape of p.config.shapes) {
      const piece = pieceFor(p.config, { shape: shape.id, width: s.w, height: s.h, material: p.config.materials[0].id });
      const bad = preflight(fitDoc(t.doc, t, piece), piece, p.config, fonts, t.sample).filter((i) => i.code === "outside");
      expect(bad, `${p.id} / ${t.name} on ${shape.id} ${s.label}`).toEqual([]);
    }
  });
});

describe("csv merge checks", () => {
  const doc = product("race-numbers").templates[0].doc;
  it("matches headings loosely and reports each bad row", () => {
    expect(rowsToRecords({ columns: ["Number", " First Name "], rows: [["1", " Al "]] })).toEqual([{ number: "1", first_name: "Al" }]);
    expect(preflightMerge(doc, { columns: ["Number", "Name"], rows: [["1", "ANA"], ["2", "BO"]] }, fonts)).toEqual([]);
    const bad = preflightMerge(doc, { columns: ["Number", "Name"], rows: [["1", "ANA"], ["", "BO"], ["1", "ANA"], ["4", "W".repeat(120)], ["5", "山"]] }, fonts);
    expect(bad.map((b) => [b.row, b.level])).toEqual([[2, "error"], [3, "warning"], [4, "error"], [5, "error"]]);
  });
  it("needs a column for every placeholder", () => expect(preflightMerge(doc, { columns: ["Number"], rows: [["1"]] }, fonts)[0].message).toContain("{{name}}"));
});

it("names files as OrderID_ProductType_Date_Output", () => {
  expect(outputName({ order: "PL-1001", product: "RaceNumber", date: new Date("2026-03-04T10:00:00Z"), output: rowLabel(6, "../Zoë O'Neil"), ext: "pdf" })).toBe("PL-1001_RaceNumber_20260304_Row-0007-Zoe-ONeil.pdf");
});

it("guards the pipeline", () => {
  const g = { paid: true, proofPending: false, proofApproved: false, filesReady: false };
  expect(blockedReason("proof", "production", g)).toMatch(/not approved/);
  expect(blockedReason("proof", "production", { ...g, proofApproved: true })).toBeNull();
  expect(blockedReason("quote", "artwork", { ...g, paid: false })).toMatch(/not paid/);
  expect(blockedReason("production", "completed", { ...g, proofApproved: true })).toMatch(/not finished/);
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
});
