import { crc32 } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { cmyk, PDFDocument, PDFImage, PDFName, PDFNumber, PDFOperator, PDFOperatorNames as Op, degrees, type PDFPage, type TransformationMatrix } from "pdf-lib";
import { holePaths, type Paint, type Piece } from "@/engine/render";
import { outline, type Cmd } from "@/engine/geometry";

/**
 * Server-side print output. Takes the same paint list as the on-screen proof
 * and writes a press-ready PDF (vector, CMYK, bleed and trim boxes, crop marks,
 * CutContour spot colour) and a high-resolution PNG.
 */

const PT = 72 / 25.4;
/** Space around the bleed for crop marks, in mm. */
const SLUG = 8;

/** Artwork bytes ready to embed. PDF uploads stay vector. */
export type Printable = { type: "png" | "pdf"; bytes: Uint8Array };
export type PrintableMap = Map<string, Printable>;

/** Simple device conversion. A colour-managed RIP would replace this in a real press room. */
function toCmyk(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const k = 1 - Math.max(r, g, b);
  if (k > 0.93) return cmyk(0, 0, 0, 1); // near-black prints as solid black ink only
  return cmyk((1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k);
}

const pathOps = (cmds: Cmd[], X: (x: number) => number, Y: (y: number) => number) => {
  const num = (v: number) => PDFNumber.of(+v.toFixed(3));
  let cx = 0, cy = 0;
  return cmds.map((c) => {
    if (c.c === "Z") return PDFOperator.of(Op.ClosePath);
    const p = c.p.map(([x, y]) => [X(x), Y(y)]);
    let args = p.flat();
    let op = c.c === "M" ? Op.MoveTo : c.c === "L" ? Op.LineTo : Op.AppendBezierCurve;
    if (c.c === "Q") { // PDF has no quadratic curves, so raise the degree
      const [[qx, qy], [x, y]] = p;
      args = [cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y];
      op = Op.AppendBezierCurve;
    }
    [cx, cy] = p[p.length - 1];
    return PDFOperator.of(op, args.map(num));
  });
};

/** Registers a real "CutContour" separation, the name cutters and lasers look for. */
function cutColourSpace(pdf: PDFDocument, page: PDFPage) {
  const fn = pdf.context.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [0, 1, 0, 0], N: 1 });
  const cs = pdf.context.register(pdf.context.obj(["Separation", "CutContour", "DeviceCMYK", fn]));
  const res = page.node.normalizedEntries().Resources;
  res.set(PDFName.of("ColorSpace"), pdf.context.obj({ Cut: cs }));
}

/**
 * What a viewer shows of a page: its crop box, turned by its rotation. The proof is drawn from that view, so print
 * must use it too. pdf-lib alone would place the uncropped, unturned page. The matrix keeps the box's own
 * proportions, because drawPage stretches it to the final size afterwards.
 */
export function visiblePage(page: PDFPage) {
  const m = page.getMediaBox(), c = page.getCropBox();
  let left = Math.max(m.x, c.x), bottom = Math.max(m.y, c.y), right = Math.min(m.x + m.width, c.x + c.width), top = Math.min(m.y + m.height, c.y + c.height);
  if (right <= left || top <= bottom) [left, bottom, right, top] = [m.x, m.y, m.x + m.width, m.y + m.height];
  const w = right - left, h = top - bottom, turn = ((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4, x = -left / w, y = -bottom / h;
  const matrix = ([
    [1, 0, 0, 1, x * w, y * h],
    [0, -h / w, w / h, 0, y * w, (1 - x) * h],
    [-1, 0, 0, -1, (1 - x) * w, (1 - y) * h],
    [0, h / w, -w / h, 0, (1 - y) * w, x * h],
  ] as TransformationMatrix[])[turn];
  return { width: turn % 2 ? h : w, height: turn % 2 ? w : h, box: { left, bottom, right, top }, matrix };
}

async function embedVisible(pdf: PDFDocument, bytes: Uint8Array) {
  const page = (await PDFDocument.load(bytes)).getPage(0), v = visiblePage(page);
  return pdf.embedPage(page, v.box, v.matrix);
}

export interface PdfJob { title: string; piece: Piece; cutLine: boolean; pages: Paint[][]; printables: PrintableMap }

export async function buildPdf(job: PdfJob): Promise<Uint8Array> {
  const { piece: p } = job, pdf = await PDFDocument.create();
  pdf.setTitle(job.title); pdf.setProducer("Platen print engine"); pdf.setCreator("Platen");
  const edge = SLUG + p.bleed, W = (p.w + 2 * edge) * PT, H = (p.h + 2 * edge) * PT;
  const X = (x: number) => (x + edge) * PT, Y = (y: number) => H - (y + edge) * PT;

  const embedded = new Map<string, Awaited<ReturnType<PDFDocument["embedPng"]>> | Awaited<ReturnType<PDFDocument["embedPage"]>>>();
  for (const [id, f] of job.printables) embedded.set(id, f.type === "png" ? await pdf.embedPng(f.bytes) : await embedVisible(pdf, f.bytes));

  for (const paints of job.pages) {
    const page = pdf.addPage([W, H]);
    page.setBleedBox(SLUG * PT, SLUG * PT, (p.w + 2 * p.bleed) * PT, (p.h + 2 * p.bleed) * PT);
    page.setTrimBox(edge * PT, edge * PT, p.w * PT, p.h * PT);

    // Nothing may print past the bleed edge.
    const q = PDFOperator.of(Op.PushGraphicsState), Q = PDFOperator.of(Op.PopGraphicsState);
    page.pushOperators(q, ...pathOps([{ c: "M", p: [[-p.bleed, -p.bleed]] }, { c: "L", p: [[p.w + p.bleed, -p.bleed]] }, { c: "L", p: [[p.w + p.bleed, p.h + p.bleed]] }, { c: "L", p: [[-p.bleed, p.h + p.bleed]] }, { c: "Z", p: [] }], X, Y),
      PDFOperator.of(Op.ClipNonZero), PDFOperator.of(Op.EndPath));
    for (const paint of paints) {
      if (paint.kind === "path") {
        const c = toCmyk(paint.color);
        page.pushOperators(PDFOperator.of(Op.NonStrokingColorCmyk, [c.cyan, c.magenta, c.yellow, c.key].map((v) => PDFNumber.of(+v.toFixed(4)))), ...pathOps(paint.cmds, X, Y), PDFOperator.of(Op.FillNonZero));
        continue;
      }
      const art = embedded.get(paint.uploadId);
      if (!art) throw new Error(`Artwork ${paint.uploadId} is missing`);
      // PDF rotates anticlockwise around the lower-left corner; the design rotates clockwise around its centre.
      const a = (-paint.rotation * Math.PI) / 180, w = paint.w * PT, h = paint.h * PT;
      const at = { x: X(paint.x) - (w / 2) * Math.cos(a) + (h / 2) * Math.sin(a), y: Y(paint.y) - (w / 2) * Math.sin(a) - (h / 2) * Math.cos(a), width: w, height: h, rotate: degrees(-paint.rotation) };
      if (art instanceof PDFImage) page.drawImage(art, at); else page.drawPage(art, at);
    }
    page.pushOperators(Q);

    const holes = holePaths(p);
    if (job.cutLine || holes.length) {
      cutColourSpace(pdf, page);
      const contours = [...(job.cutLine ? [outline(p.shape, p.w, p.h)] : []), ...holes];
      page.pushOperators(q, PDFOperator.of(Op.StrokingColorspace, [PDFName.of("Cut")]), PDFOperator.of(Op.StrokingColorN, [PDFNumber.of(1)]), PDFOperator.of(Op.SetLineWidth, [PDFNumber.of(0.25)]),
        ...contours.flatMap((c) => [...pathOps(c, X, Y), PDFOperator.of(Op.StrokePath)]), Q);
    }

    const black = cmyk(0, 0, 0, 1), gap = p.bleed + 1.5, len = SLUG - 2.5;
    for (const [x, dx] of [[0, -1], [p.w, 1]]) for (const [y, dy] of [[0, -1], [p.h, 1]]) {
      page.drawLine({ start: { x: X(x + dx * gap), y: Y(y) }, end: { x: X(x + dx * (gap + len)), y: Y(y) }, thickness: 0.25, color: black });
      page.drawLine({ start: { x: X(x), y: Y(y + dy * gap) }, end: { x: X(x), y: Y(y + dy * (gap + len)) }, thickness: 0.25, color: black });
    }
  }
  return pdf.save();
}

/** Writes the true print resolution into the PNG header. */
function setDpi(png: Buffer, dpi: number) {
  const data = Buffer.alloc(13), ppm = Math.round(dpi / 0.0254);
  data.write("pHYs", 0, "latin1"); data.writeUInt32BE(ppm, 4); data.writeUInt32BE(ppm, 8); data[12] = 1;
  const len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(9); crc.writeUInt32BE(crc32(data));
  return Buffer.concat([png.subarray(0, 33), len, data, crc, png.subarray(33)]); // straight after IHDR
}

export function rasterise(svg: string, width: number, dpi?: number, background?: string): Buffer {
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: Math.max(1, Math.round(width)) }, background, font: { loadSystemFonts: false } }).render().asPng());
  return dpi ? setDpi(png, dpi) : png;
}

export const dataUrl = (png: Uint8Array) => `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

/** One-ink version of a picture: dark areas become solid black, light areas become transparent. */
export async function toMono(png: Uint8Array): Promise<Buffer> {
  const img = sharp(png);
  const { width, height } = await img.metadata();
  const mask = await img.clone().flatten({ background: "#ffffff" }).greyscale().threshold(150).negate().toColourspace("b-w").raw().toBuffer();
  return sharp({ create: { width: width!, height: height!, channels: 3, background: "#111111" } }).joinChannel(mask, { raw: { width: width!, height: height!, channels: 1 } }).png().toBuffer();
}
