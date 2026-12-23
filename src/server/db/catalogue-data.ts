import type { DesignDoc, DesignElement, Pricing, ProductConfig, FontId, ShapeId } from "@/engine/types";

/** The starting catalogue. After seeding, prices and options are edited in Admin > Products. */

const INK = "#111111";
let n = 0;
const id = () => `t${++n}`;
type TextOpts = { font?: FontId; color?: string; align?: "left" | "center" | "right"; min?: number; tracking?: number; rotation?: number };
/** Text box: centre x/y and size in mm, preferred size in points. */
const T = (text: string, x: number, y: number, w: number, h: number, pt: number, o: TextOpts = {}): DesignElement => ({
  id: id(), type: "text", text, x, y, w, h, maxPt: pt, minPt: o.min ?? Math.max(6, Math.round(pt * 0.35)), font: o.font ?? "anton", color: o.color ?? "#ffffff",
  align: o.align ?? "center", tracking: o.tracking ?? 0, minTracking: Math.min(o.tracking ?? 0, -20), fit: true, rotation: o.rotation ?? 0,
});
const S = (shape: "rect" | "ellipse", x: number, y: number, w: number, h: number, color: string, rotation = 0): DesignElement => ({ id: id(), type: "shape", shape, x, y, w, h, color, rotation });
const D = (background: string | null, elements: DesignElement[], top?: [number, string], bottom?: [number, string]): DesignDoc => ({
  v: 1, background, bandTop: top ? { mm: top[0], color: top[1] } : null, bandBottom: bottom ? { mm: bottom[0], color: bottom[1] } : null, elements,
});

export interface SeedTemplate { name: string; w: number; h: number; shape: ShapeId; material?: string; doc: DesignDoc; sample?: Record<string, string> }
export interface SeedProduct { id: string; code: string; name: string; summary: string; description: string; config: ProductConfig; pricing: Pricing; templates: SeedTemplate[] }
export interface SeedDivision { id: string; name: string; summary: string; products: SeedProduct[] }

export const CATALOGUE: SeedDivision[] = [
  {
    id: "labels-stickers", name: "Labels & stickers", summary: "Jars, laptops, boxes and helmets",
    products: [{
      id: "labels-stickers", code: "Label", name: "Labels & stickers", summary: "Cut to any size and shape, from 20 mm to 300 mm.",
      description: "Tell us the exact size you need and we cut to it. Vinyl shrugs off rain and dishwashers. Kraft suits dry goods and packaging.",
      config: {
        width: { min: 20, max: 300, default: 70 }, height: { min: 20, max: 300, default: 70 },
        presets: [{ label: "Round 50", w: 50, h: 50 }, { label: "Square 70", w: 70, h: 70 }, { label: "Jar 90 × 50", w: 90, h: 50 }, { label: "Bottle 80 × 110", w: 80, h: 110 }],
        shapes: [{ id: "ellipse", label: "Round / oval" }, { id: "rounded", label: "Rounded" }, { id: "rect", label: "Square cut" }, { id: "shield", label: "Shield" }],
        materials: [
          { id: "gloss-vinyl", label: "Gloss vinyl", note: "Waterproof", rate: 1.6, swatch: "#ffffff" },
          { id: "matt-vinyl", label: "Matt vinyl", note: "Waterproof, no glare", rate: 1.75, swatch: "#f6f6f4" },
          { id: "kraft", label: "Kraft paper", note: "Dry use only", rate: 1.2, swatch: "#c79f6e" },
        ],
        options: [{ id: "adhesive", label: "Adhesive", choices: [{ id: "permanent", label: "Permanent", add: 0 }, { id: "removable", label: "Removable", add: 8 }] }],
        quantity: { min: 25, max: 20000, default: 250 }, bleed: 2, safe: 2.5, dpi: 300, colour: "full", minPt: 5, cutLine: true, variable: true, holes: [],
      },
      pricing: { setup: 900, unit: 28, minimum: 1800, tiers: [{ from: 100, pct: 8 }, { from: 250, pct: 15 }, { from: 500, pct: 24 }, { from: 1000, pct: 34 }, { from: 5000, pct: 45 }] },
      templates: [
        { name: "Northbound Coffee", w: 70, h: 70, shape: "ellipse", doc: D("#12332d", [S("ellipse", 35, 35, 61, 61, "#f3b61f"), S("ellipse", 35, 35, 58, 58, "#12332d"), T("NORTHBOUND", 35, 28, 48, 12, 30, { color: "#f3b61f" }), S("rect", 35, 37, 34, 0.7, "#f3b61f"), T("COFFEE ROASTERS", 35, 41.5, 40, 5, 11, { font: "barlow", tracking: 80 }), T("Batch 14", 35, 50, 24, 6, 14, { font: "lobster", color: "#f3b61f" })]) },
        { name: "Slow Burn hot sauce", w: 90, h: 50, shape: "rect", doc: D("#d92818", [T("SLOW BURN", 45, 20, 82, 22, 58, { color: "#ffe14d" }), T("SMOKED CHILLI & PLUM", 45, 35.5, 72, 6, 14, { font: "barlow", tracking: 60 }), T("250 ml", 74, 44, 20, 5, 10, { font: "poppins", align: "right" }), T("Heat 4 of 5", 18, 44, 28, 5, 10, { font: "poppins", align: "left" })]) },
        { name: "Fell Bees honey", w: 80, h: 110, shape: "rounded", material: "kraft", doc: D(null, [S("ellipse", 40, 34, 44, 44, INK), T("FELL\nBEES", 40, 34, 34, 26, 38, { font: "slab", color: "#ffc83d" }), T("Heather honey", 40, 67, 62, 12, 28, { font: "lobster", color: INK }), S("rect", 40, 78, 50, 0.8, INK), T("RAW  /  340 G  /  CUMBRIA", 40, 86, 62, 6, 12, { font: "barlow", color: INK, tracking: 40 })]) },
      ],
    }],
  },
  {
    id: "race-numbers", name: "Race & event numbers", summary: "Personalised from one spreadsheet",
    products: [{
      id: "race-numbers", code: "RaceNumber", name: "Race & event numbers", summary: "Upload your entry list and every runner gets their own bib.",
      description: "Design one bib, then upload a spreadsheet. Each row becomes its own print file, and long names shrink to fit. Tyvek will not tear or soak through.",
      config: {
        width: { min: 120, max: 260, default: 210 }, height: { min: 100, max: 240, default: 180 },
        presets: [{ label: "Standard 210 × 180", w: 210, h: 180 }, { label: "Compact 180 × 150", w: 180, h: 150 }, { label: "Junior 150 × 120", w: 150, h: 120 }],
        shapes: [{ id: "rect", label: "Square cut" }, { id: "rounded", label: "Rounded" }],
        materials: [{ id: "tyvek", label: "Tyvek 75 gsm", note: "Tear-proof", rate: 1.15, swatch: "#ffffff" }, { id: "aquaprint", label: "Waterproof paper", note: "Recyclable", rate: 0.9, swatch: "#fcfcf8" }],
        options: [{ id: "pins", label: "Safety pins", choices: [{ id: "none", label: "No pins", add: 0 }, { id: "four", label: "4 pins per bib", add: 60 }] }],
        quantity: { min: 10, max: 5000, default: 150 }, bleed: 3, safe: 7, dpi: 300, colour: "full", minPt: 10, cutLine: false, variable: true,
        holes: [{ x: 0.035, y: 0.04, d: 5 }, { x: 0.965, y: 0.04, d: 5 }, { x: 0.035, y: 0.96, d: 5 }, { x: 0.965, y: 0.96, d: 5 }],
      },
      pricing: { setup: 1500, unit: 170, minimum: 3000, tiers: [{ from: 100, pct: 10 }, { from: 250, pct: 18 }, { from: 500, pct: 26 }, { from: 1000, pct: 35 }] },
      templates: [
        { name: "Harbour 10K", w: 210, h: 180, shape: "rect", sample: { number: "1047", name: "PRIYA" }, doc: D("#ffffff", [T("HARBOUR 10K", 105, 24, 170, 22, 66, { color: "#ffffff" }), T("{{number}}", 105, 88, 186, 72, 250, { color: "#0b2f6b", min: 90 }), T("{{name}}", 105, 139, 170, 17, 50, { font: "barlow", color: "#0b2f6b", min: 16, tracking: 40 }), T("WAVE A   /   START 09:00", 105, 163, 150, 9, 22, { font: "barlow", tracking: 60 })], [42, "#0a57d0"], [27, "#0b2f6b"]) },
        { name: "Dusk Trail Half", w: 210, h: 180, shape: "rect", sample: { number: "318", name: "TOMASZ W" }, doc: D("#ff7a1a", [T("DUSK TRAIL HALF", 105, 21, 160, 16, 46, { font: "bebas", color: "#1d1038", tracking: 40 }), T("{{number}}", 105, 85, 186, 84, 290, { color: "#1d1038", min: 90 }), T("{{name}}", 105, 158, 170, 16, 46, { font: "bebas", min: 16, tracking: 30 })], undefined, [42, "#1d1038"]) },
        { name: "Junior fun run", w: 150, h: 120, shape: "rounded", sample: { number: "27", name: "Maya" }, doc: D("#ffd52e", [S("ellipse", 75, 54, 70, 70, "#ffffff"), T("{{number}}", 75, 54, 54, 40, 130, { font: "archivo", color: "#e01f5a", min: 40 }), T("{{name}}", 75, 104, 110, 14, 40, { font: "lobster", min: 14 })], undefined, [32, "#e01f5a"]) },
      ],
    }],
  },
  {
    id: "mtb-boards", name: "MTB boards", summary: "Handlebar plates that survive the trail",
    products: [{
      id: "mtb-boards", code: "MTBBoard", name: "MTB number boards", summary: "Handlebar number boards, cut and drilled for zip ties.",
      description: "Rigid, waterproof plates shaped to clear brake hoses. Holes are drilled and ready for zip ties. Upload a rider list to number a whole field.",
      config: {
        width: { min: 140, max: 240, default: 190 }, height: { min: 140, max: 260, default: 200 },
        presets: [{ label: "Enduro 190 × 200", w: 190, h: 200 }, { label: "XC 160 × 170", w: 160, h: 170 }, { label: "Downhill 220 × 240", w: 220, h: 240 }],
        shapes: [{ id: "board", label: "Tapered plate" }, { id: "rounded", label: "Rounded plate" }],
        materials: [{ id: "polyprop", label: "Polypropylene 0.8 mm", note: "Bends, never cracks", rate: 4.2, swatch: "#ffffff" }, { id: "correx", label: "Fluted board 4 mm", note: "Rigid and light", rate: 3.4, swatch: "#fafafa" }],
        options: [{ id: "ties", label: "Zip ties", choices: [{ id: "none", label: "No ties", add: 0 }, { id: "three", label: "3 ties per board", add: 90 }] }],
        quantity: { min: 5, max: 2000, default: 60 }, bleed: 3, safe: 7, dpi: 300, colour: "full", minPt: 12, cutLine: true, variable: true,
        holes: [{ x: 0.09, y: 0.075, d: 6 }, { x: 0.91, y: 0.075, d: 6 }, { x: 0.5, y: 0.965, d: 6 }],
      },
      pricing: { setup: 1800, unit: 850, minimum: 3500, tiers: [{ from: 50, pct: 8 }, { from: 100, pct: 15 }, { from: 250, pct: 23 }, { from: 500, pct: 30 }] },
      templates: [
        { name: "Rootdown Enduro", w: 190, h: 200, shape: "board", sample: { number: "86", name: "J. OKAFOR" }, doc: D("#111816", [T("ROOTDOWN ENDURO", 95, 21, 132, 16, 44, { font: "bebas", color: "#111816", tracking: 40 }), T("{{number}}", 95, 88, 164, 82, 290, { color: "#c6f221", min: 90 }), T("{{name}}", 95, 148, 104, 14, 38, { font: "barlow", min: 14, tracking: 40 }), T("STAGES 1 TO 5", 95, 170, 66, 8, 20, { font: "barlow", color: "#c6f221", tracking: 80 })], [36, "#c6f221"]) },
        { name: "Quarry Cup XC", w: 160, h: 170, shape: "board", sample: { number: "214", name: "EVANS" }, doc: D("#ffffff", [T("QUARRY CUP", 80, 20, 104, 14, 40, { font: "archivo", color: "#ffffff" }), T("{{number}}", 80, 76, 140, 62, 210, { color: "#0f1a2b", min: 80 }), S("rect", 80, 117, 70, 1.6, "#e5341d"), T("{{name}}", 80, 129, 80, 13, 34, { font: "barlow", color: "#0f1a2b", min: 13, tracking: 40 })], [34, "#e5341d"]) },
      ],
    }],
  },
  {
    id: "stamps", name: "Stamps", summary: "Laser-engraved rubber, self-inking or wood",
    products: [{
      id: "stamps", code: "Stamp", name: "Custom stamps", summary: "Laser-engraved rubber with a crisp, single-colour impression.",
      description: "Stamps print in one ink, so artwork here is solid black. Logos are converted to one colour for you. Lines as fine as 0.2 mm hold up.",
      config: {
        width: { min: 15, max: 110, default: 58 }, height: { min: 10, max: 80, default: 24 },
        presets: [{ label: "Address 58 × 24", w: 58, h: 24 }, { label: "Round 40", w: 40, h: 40 }, { label: "Large 80 × 50", w: 80, h: 50 }],
        shapes: [{ id: "rect", label: "Rectangle" }, { id: "ellipse", label: "Round / oval" }],
        materials: [{ id: "self-inking", label: "Self-inking mount", note: "Thousands of impressions", rate: 130, swatch: "#ffffff" }, { id: "wooden", label: "Wooden handle", note: "Use with an ink pad", rate: 95, swatch: "#ffffff" }],
        options: [{ id: "ink", label: "Ink colour", choices: [{ id: "black", label: "Black", add: 0 }, { id: "blue", label: "Blue", add: 0 }, { id: "red", label: "Red", add: 0 }] }],
        quantity: { min: 1, max: 500, default: 1 }, bleed: 0, safe: 1, dpi: 600, colour: "mono", minPt: 5, cutLine: false, variable: false, holes: [],
      },
      pricing: { setup: 0, unit: 9400, minimum: 0, tiers: [{ from: 5, pct: 6 }, { from: 20, pct: 14 }, { from: 100, pct: 25 }] },
      templates: [
        { name: "Address stamp", w: 58, h: 24, shape: "rect", doc: D(null, [T("FERN & FLINT CERAMICS", 29, 6, 52, 5.5, 14, { font: "archivo", color: INK, min: 6 }), S("rect", 29, 10.2, 52, 0.4, INK), T("Unit 4, Tannery Yard\nKendal LA9 4AB", 29, 16.6, 52, 9.5, 11, { font: "poppins", color: INK, min: 6 })]) },
        { name: "Handmade seal", w: 40, h: 40, shape: "ellipse", doc: D(null, [S("ellipse", 20, 20, 26, 26, INK), T("BY\nHAND", 20, 20, 16, 14, 24, { font: "slab", color: INK })]) },
        { name: "Paid", w: 58, h: 24, shape: "rect", doc: D(null, [S("rect", 29, 2, 54, 0.8, INK), S("rect", 29, 22, 54, 0.8, INK), T("PAID", 29, 12, 50, 14, 54, { font: "archivo", color: INK, tracking: 60 })]) },
      ],
    }],
  },
  {
    id: "trophies", name: "Trophies", summary: "Awards with every winner's name",
    products: [{
      id: "trophies", code: "Trophy", name: "Trophies & awards", summary: "Freestanding awards, printed in colour and personalised by list.",
      description: "Thick acrylic, brushed aluminium or walnut, supplied with a base. Upload a list of categories and winners to make a full set in one order.",
      config: {
        width: { min: 80, max: 220, default: 130 }, height: { min: 100, max: 300, default: 190 },
        presets: [{ label: "Classic 130 × 190", w: 130, h: 190 }, { label: "Desk 100 × 140", w: 100, h: 140 }, { label: "Champion 180 × 260", w: 180, h: 260 }],
        shapes: [{ id: "arch", label: "Arch" }, { id: "shield", label: "Shield" }, { id: "rounded", label: "Block" }],
        materials: [{ id: "aluminium", label: "Brushed aluminium", note: "3 mm face", rate: 38, swatch: "#d3d7da" }, { id: "acrylic", label: "Frosted acrylic", note: "10 mm, polished edge", rate: 46, swatch: "#e6eff1" }, { id: "walnut", label: "Walnut", note: "18 mm, oiled", rate: 42, swatch: "#6b4429" }],
        options: [{ id: "box", label: "Packaging", choices: [{ id: "sleeve", label: "Card sleeve", add: 0 }, { id: "box", label: "Lined gift box", add: 4200 }] }],
        quantity: { min: 1, max: 1000, default: 3 }, bleed: 2, safe: 9, dpi: 300, colour: "full", minPt: 9, cutLine: true, variable: true, holes: [],
      },
      pricing: { setup: 1200, unit: 9800, minimum: 0, tiers: [{ from: 10, pct: 7 }, { from: 50, pct: 14 }, { from: 100, pct: 22 }] },
      templates: [
        { name: "League champions", w: 130, h: 190, shape: "arch", material: "walnut", sample: { award: "Champions", name: "Eastgate FC" }, doc: D(null, [S("ellipse", 65, 55, 56, 56, "#e8b53a"), T("1", 65, 55, 32, 40, 130, { font: "slab", color: "#4a2c17" }), T("{{award}}", 65, 105, 104, 20, 54, { font: "lobster", color: "#e8b53a", min: 16 }), T("{{name}}", 65, 129, 104, 16, 38, { font: "archivo", min: 12 }), S("rect", 65, 146, 40, 0.8, "#e8b53a"), T("SUNDAY LEAGUE 2026", 65, 160, 96, 9, 20, { font: "barlow", tracking: 60 })]) },
        { name: "Hill climb award", w: 130, h: 190, shape: "shield", material: "aluminium", sample: { award: "FASTEST ASCENT", name: "Rosa Lindqvist" }, doc: D(null, [T("HILL CLIMB", 65, 26, 104, 22, 62, { color: "#ffffff" }), T("{{award}}", 65, 76, 100, 18, 44, { font: "bebas", color: "#0d5c4d", min: 16, tracking: 30 }), T("{{name}}", 65, 102, 96, 15, 34, { font: "poppins", color: "#1a1f22", min: 11 }), T("4.2 KM  /  310 M", 65, 128, 70, 9, 20, { font: "barlow", color: "#1a1f22", tracking: 40 })], [48, "#0d5c4d"]) },
      ],
    }],
  },
  {
    id: "laser-cut", name: "Laser-cut work", summary: "Signs, tags and coasters in wood and acrylic",
    products: [{
      id: "laser-cut", code: "LaserCut", name: "Laser-cut work", summary: "Cut to your outline and engraved with your artwork.",
      description: "The outline is cut and your artwork is engraved into the surface, so it is always one colour. The cut path goes to the laser as its own layer.",
      config: {
        width: { min: 20, max: 600, default: 120 }, height: { min: 20, max: 400, default: 80 },
        presets: [{ label: "Coaster 95", w: 95, h: 95 }, { label: "Tag 60 × 30", w: 60, h: 30 }, { label: "Door sign 240 × 120", w: 240, h: 120 }],
        shapes: [{ id: "rounded", label: "Rounded" }, { id: "ellipse", label: "Round / oval" }, { id: "rect", label: "Square cut" }, { id: "shield", label: "Shield" }, { id: "arch", label: "Arch" }],
        materials: [{ id: "birch", label: "Birch ply 3 mm", note: "Pale, warm grain", rate: 17, swatch: "#e2c79a" }, { id: "oak", label: "Oak veneer 4 mm", note: "Richer grain", rate: 24, swatch: "#c69c66" }, { id: "acrylic", label: "Frosted acrylic 3 mm", note: "Weatherproof", rate: 26, swatch: "#dfe9ea" }],
        options: [{ id: "finish", label: "Finish", choices: [{ id: "raw", label: "Raw", add: 0 }, { id: "sealed", label: "Sealed", add: 350 }] }],
        quantity: { min: 1, max: 5000, default: 20 }, bleed: 0, safe: 4, dpi: 300, colour: "mono", minPt: 7, cutLine: true, variable: true, holes: [],
      },
      pricing: { setup: 800, unit: 550, minimum: 1600, tiers: [{ from: 25, pct: 6 }, { from: 100, pct: 14 }, { from: 250, pct: 22 }, { from: 1000, pct: 32 }] },
      templates: [
        { name: "Taproom coaster", w: 95, h: 95, shape: "ellipse", material: "birch", doc: D(null, [T("LOCK\nKEEPER", 47.5, 42, 66, 32, 50, { font: "slab", color: INK }), S("rect", 47.5, 62, 46, 1, INK), T("TAPROOM & BREWERY", 47.5, 69, 52, 6, 13, { font: "barlow", color: INK, tracking: 60 })]) },
        { name: "Studio door sign", w: 240, h: 120, shape: "rounded", material: "oak", doc: D(null, [T("Please knock", 120, 50, 200, 48, 120, { font: "lobster", color: INK }), S("rect", 120, 80, 120, 1.2, INK), T("RECORDING IN PROGRESS", 120, 94, 180, 11, 28, { font: "barlow", color: INK, tracking: 100 })]) },
        { name: "Guest name tags", w: 60, h: 30, shape: "rounded", material: "birch", sample: { name: "Oluwaseun", table: "4" }, doc: D(null, [T("{{name}}", 30, 12, 50, 12, 30, { font: "lobster", color: INK, min: 9 }), T("TABLE {{table}}", 30, 23, 40, 4.5, 12, { font: "barlow", color: INK, tracking: 80, min: 7 })]) },
      ],
    }],
  },
];
