"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Circle, CircleAlert, CircleCheck, Copy, Eye, ImagePlus, LayoutTemplate, ListOrdered, PaintBucket, Redo2, Ruler, Save, Square, Trash2, TriangleAlert, Type, Undo2, X } from "lucide-react";
import { clampBox, safeEdges } from "@/engine/geometry";
import { formatMoney, formatUnit, type TaxSettings } from "@/engine/pricing";
import { MONO_INK, preflight, preflightMerge, readinessScore, rowsToRecords, variablesIn } from "@/engine/preflight";
import { fitDoc, pieceFor, renderSvg } from "@/engine/render";
import { FONTS, layoutText } from "@/engine/text";
import { FONT_IDS, type DesignDoc, type DesignElement, type FontId, type Issue, type Selection, type TextElement, type VariableData } from "@/engine/types";
import { api, ApiError, imageUrl, uploadFile } from "@/lib/api";
import { toQuery } from "@/lib/selection";
import { NumberInput, SelectionFields, usePrice, type ConfigurableProduct } from "../configurator";
import { Field, Notice } from "../ui";
import { Canvas } from "./canvas";
import { CsvPanel } from "./csv-panel";
import { useFonts } from "./use-fonts";

export interface DesignerTemplate { id: string; name: string; width: number; height: number; shape: string; material: string | null; doc: DesignDoc; sampleRow: Record<string, string> | null; art: string }
export interface DesignerProps {
  product: ConfigurableProduct; tax: TaxSettings; templates: DesignerTemplate[]; signedIn: boolean; isAdmin: boolean;
  initial: { selection: Selection; doc: DesignDoc; data: VariableData | null; name?: string; sampleRow?: Record<string, string> | null };
  /** Editing a saved design. */
  designId?: string;
  /** Preparing the next proof version of an order. Size and quantity are fixed because they are paid for. */
  order?: { id: string; number: string; nextVersion: number; back: string };
  restoreDraft?: boolean;
}

type Tab = "templates" | "text" | "image" | "background" | "list" | "size";
type Size = Pick<Selection, "shape" | "width" | "height">;
/** One undo step. The size travels with the artwork, because the artwork was fitted to it. */
interface Step { doc: DesignDoc; size: Size }
const sizeOf = (s: Selection): Size => ({ shape: s.shape, width: s.width, height: s.height });
const uid = () => Math.random().toString(36).slice(2, 10);
const PALETTE = ["#111111", "#ffffff", "#c9005f", "#e5341d", "#ff7a1a", "#ffd52e", "#c6f221", "#0b6b4a", "#009fe3", "#0b2f6b", "#5b2a86", "#6b4429"];

/** Palette plus a custom picker, or a single solid ink for stamps and engraving. */
const Colours = ({ mono, value, onPick, none }: { mono: boolean; value: string | null; onPick: (c: string | null) => void; none?: string }) => mono ? (
  <div className="flex flex-wrap gap-2">{none && <button type="button" aria-pressed={!value} className={`btn btn-sm ${value ? "btn-line" : "bg-ink text-white"}`} onClick={() => onPick(null)}>{none}</button>}<button type="button" aria-pressed={value === MONO_INK} className={`btn btn-sm ${value === MONO_INK ? "bg-ink text-white" : "btn-line"}`} onClick={() => onPick(MONO_INK)}>Solid ink</button></div>
) : (
  <div className="flex flex-wrap items-center gap-2">
    {none && <button type="button" aria-pressed={!value} className={`btn btn-sm ${value ? "btn-line" : "bg-ink text-white"}`} onClick={() => onPick(null)}>{none}</button>}
    {PALETTE.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} className={`size-9 rounded-full border border-edge ${value === c ? "outline-3 outline-offset-2 outline-accent" : ""}`} style={{ background: c }} />)}
    <label className="relative size-9 overflow-hidden rounded-full border border-edge" style={{ background: "conic-gradient(red,yellow,lime,aqua,blue,magenta,red)" }}><span className="sr-only">Custom colour</span><input type="color" value={value ?? "#ffffff"} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>
  </div>
);

export function Designer({ product, tax, templates, signedIn, isAdmin, initial, designId, order, restoreDraft }: DesignerProps) {
  const { config } = product, mono = config.colour === "mono", { fonts, failed } = useFonts(), draftKey = `platen-draft:${product.id}`;
  const [selection, setSelection] = useState(initial.selection), [doc, setDoc] = useState(initial.doc), [data, setData] = useState(initial.data);
  const [sampleRow, setSampleRow] = useState(initial.sampleRow ?? null), [name, setName] = useState(initial.name ?? ""), [savedId, setSavedId] = useState(designId);
  const [picked, setPicked] = useState<string | null>(null), [tab, setTab] = useState<Tab>(initial.doc.elements.length ? "text" : "templates"), [rowIndex, setRowIndex] = useState(0);
  const [past, setPast] = useState<Step[]>([]), [future, setFuture] = useState<Step[]>([]), stable = useRef(initial.doc), size = useRef(sizeOf(initial.selection));
  const fitted = useRef<{ from: Step; result: DesignDoc } | null>(null);
  const [preview, setPreview] = useState(false), [busy, setBusy] = useState<string | null>(null), [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null), [note, setNote] = useState("");
  const textBox = useRef<HTMLTextAreaElement>(null), imageInput = useRef<HTMLInputElement>(null), dirty = useRef(false);

  const valid = Number.isFinite(selection.width) && Number.isFinite(selection.height) && selection.width >= config.width.min && selection.width <= config.width.max && selection.height >= config.height.min && selection.height <= config.height.max;
  const [shown, setShown] = useState(initial.selection); // last selection with a drawable size
  const piece = useMemo(() => pieceFor(config, shown), [config, shown]);
  const edges = useMemo(() => safeEdges(piece.shape, piece.w, piece.h, piece.safe), [piece]);
  const vars = variablesIn(doc), row = data ? rowsToRecords(data)[rowIndex] : (sampleRow ?? undefined);
  const effective = data && vars.length ? { ...selection, quantity: data.rows.length } : selection, price = usePrice(product, effective, tax);
  const el = doc.elements.find((e) => e.id === picked) ?? null;

  /* ---- history ---- */
  const commit = useCallback((next: DesignDoc, nextSize?: Size) => { const before = { doc: stable.current, size: size.current }; setPast((p) => [...p.slice(-59), before]); setFuture([]); stable.current = next; if (nextSize) size.current = nextSize; dirty.current = true; setDoc(next); }, []);
  const restore = useCallback((s: Step) => { stable.current = s.doc; size.current = s.size; dirty.current = true; setDoc(s.doc); setShown((x) => ({ ...x, ...s.size })); setSelection((x) => ({ ...x, ...s.size })); }, []);
  const undo = useCallback(() => { if (!past.length) return; const now = { doc: stable.current, size: size.current }; setFuture((f) => [now, ...f]); setPast(past.slice(0, -1)); restore(past[past.length - 1]); }, [past, restore]);
  const redo = useCallback(() => { if (!future.length) return; const [n, ...rest] = future, now = { doc: stable.current, size: size.current }; setPast((p) => [...p, now]); setFuture(rest); restore(n); }, [future, restore]);

  const put = useCallback((next: DesignElement, done = true) => { const d = { ...doc, elements: doc.elements.map((e) => (e.id === next.id ? next : e)) }; if (done) commit(d); else setDoc(d); }, [doc, commit]);
  /** Applies a change and keeps the element printable. */
  const edit = useCallback((patch: Partial<TextElement> & Partial<DesignElement>) => { if (el) put(clampBox({ ...el, ...patch } as DesignElement, edges, [piece.w / 2, piece.h / 2])); }, [el, put, edges, piece]);
  /** Reads the newest artwork, because an image can finish uploading long after the click. */
  const add = (e: DesignElement) => { const placed = clampBox(e, edges, [piece.w / 2, piece.h / 2]), now = stable.current; commit({ ...now, elements: [...now.elements, placed] }); setPicked(placed.id); };
  const remove = useCallback(() => { if (!picked) return; commit({ ...doc, elements: doc.elements.filter((e) => e.id !== picked) }); setPicked(null); }, [picked, doc, commit]);
  const duplicate = useCallback(() => { if (!el) return; const c = clampBox({ ...el, id: uid(), x: el.x + piece.w * 0.04, y: el.y + piece.h * 0.04 }, edges, [piece.w / 2, piece.h / 2]); commit({ ...doc, elements: [...doc.elements, c] }); setPicked(c.id); }, [el, doc, commit, edges, piece]);
  const reorder = (by: 1 | -1) => { const i = doc.elements.findIndex((e) => e.id === picked), j = i + by; if (i < 0 || j < 0 || j >= doc.elements.length) return; const list = [...doc.elements]; [list[i], list[j]] = [list[j], list[i]]; commit({ ...doc, elements: list }); };

  /* ---- size changes re-fit the artwork ---- */
  function changeSelection(s: Selection) {
    setSelection(s); dirty.current = true;
    const ok = [["width", s.width], ["height", s.height]].every(([k, v]) => { const r = config[k as "width"]; return Number.isFinite(v) && (v as number) >= r.min && (v as number) <= r.max; });
    if (!ok) return;
    if (s.width !== shown.width || s.height !== shown.height || s.shape !== shown.shape) {
      // Several size changes in a row all start from the artwork before the first one. Typing 250 passes through 25,
      // and fitting step by step would leave everything shrunk.
      const from = fitted.current?.result === stable.current ? fitted.current.from : { doc: stable.current, size: size.current };
      const result = fitDoc(from.doc, { w: from.size.width, h: from.size.height }, pieceFor(config, s));
      fitted.current = { from, result };
      commit(result, sizeOf(s));
    }
    setShown(s);
  }
  function applyTemplate(t: DesignerTemplate) {
    commit(fitDoc(structuredClone(t.doc), { w: t.width, h: t.height }, piece)); setSampleRow(t.sampleRow); setPicked(null); setData(null); setRowIndex(0);
  }

  /* ---- checks: the same function the server runs ---- */
  const issues = useMemo<Issue[]>(() => {
    if (!fonts) return [];
    const list = preflight(doc, piece, config, fonts, row);
    if (vars.length && !data) list.push({ level: "error", code: "data", message: "Add your list of names or numbers" });
    if (data && vars.length) { const m = preflightMerge(doc, data, fonts).filter((i) => i.level === "error"); if (m.length) list.push({ level: "error", code: "data", message: m[0].row ? `Row ${m[0].row}: ${m[0].message}${m.length > 1 ? `, and ${m.length - 1} more` : ""}` : m[0].message }); }
    return list;
  }, [doc, piece, config, fonts, row, data, vars.length]);
  const errors = issues.filter((i) => i.level === "error"), bad = useMemo(() => new Set(issues.filter((i) => i.level === "error" && i.elementId).map((i) => i.elementId!)), [issues]), score = readinessScore(issues);

  /* ---- drafts survive a login or an accidental refresh ---- */
  useEffect(() => {
    if (!restoreDraft) return;
    // localStorage only exists in the browser, so the draft has to be read after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { const d = JSON.parse(localStorage.getItem(draftKey) ?? "null"); if (d?.doc) { setSelection(d.selection); setShown(d.selection); stable.current = d.doc; size.current = sizeOf(d.selection); setDoc(d.doc); setData(d.data); setSampleRow(d.sampleRow ?? null); dirty.current = true; } } catch { /* a damaged draft is ignored */ }
  }, [restoreDraft, draftKey]);
  const saveDraft = useCallback(() => { try { localStorage.setItem(draftKey, JSON.stringify({ selection: shown, doc, data, sampleRow })); } catch { /* storage may be full or blocked */ } }, [draftKey, shown, doc, data, sampleRow]);
  useEffect(() => { if (order || designId || !dirty.current) return; const t = setTimeout(saveDraft, 600); return () => clearTimeout(t); }, [saveDraft, order, designId]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty.current && (order || designId)) e.preventDefault(); }; addEventListener("beforeunload", h); return () => removeEventListener("beforeunload", h); }, [order, designId]);

  /* ---- keyboard ---- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input,textarea,select"), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (typing) return;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (mod && k === "y") { e.preventDefault(); redo(); }
      else if (mod && k === "d" && el) { e.preventDefault(); duplicate(); }
      else if ((k === "delete" || k === "backspace") && el) { e.preventDefault(); remove(); }
      else if (k === "escape") setPicked(null);
      else if (el && k.startsWith("arrow") && !(e.target as HTMLElement).closest("[role=radiogroup]")) { e.preventDefault(); const s = e.shiftKey ? 5 : 0.5; edit({ x: el.x + (k === "arrowleft" ? -s : k === "arrowright" ? s : 0), y: el.y + (k === "arrowup" ? -s : k === "arrowdown" ? s : 0) }); }
    };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  }, [el, undo, redo, duplicate, remove, edit]);

  /* ---- actions ---- */
  const ink = mono ? MONO_INK : "#111111";
  const addText = (text: string, k = 1) => add({ id: uid(), type: "text", text, font: "anton", color: ink, align: "center", maxPt: Math.max(config.minPt, Math.round(piece.h * 0.32 * k)), minPt: config.minPt, tracking: 0, minTracking: -20, fit: true, x: piece.w / 2, y: piece.h / 2, w: piece.w * 0.7, h: piece.h * 0.2 * k, rotation: 0 });
  const addShape = (shape: "rect" | "ellipse") => add({ id: uid(), type: "shape", shape, color: ink, x: piece.w / 2, y: piece.h / 2, w: Math.min(piece.w, piece.h) * 0.4, h: Math.min(piece.w, piece.h) * 0.4, rotation: 0 });

  const toLogin = () => { saveDraft(); location.assign(`/signup?next=${encodeURIComponent(`/design/${product.id}?${toQuery(shown)}&draft=1`)}`); };
  async function addImage(file: File) {
    if (!signedIn) return toLogin();
    setBusy("Uploading"); setMessage(null);
    try {
      const u = await uploadFile(file, "image", (p) => setBusy(p < 100 ? `Uploading ${p}%` : "Checking the file")), pxW = u.meta.pxW!, pxH = u.meta.pxH!, k = Math.min((piece.w * 0.5) / pxW, (piece.h * 0.5) / pxH);
      add({ id: uid(), type: "image", uploadId: u.id, pxW, pxH, x: piece.w / 2, y: piece.h / 2, w: pxW * k, h: pxH * k, rotation: 0 });
      if (u.meta.notes?.length) setMessage({ tone: "ok", text: u.meta.notes.join(". ") });
    } catch (e) { setMessage({ tone: "bad", text: (e as Error).message }); } finally { setBusy(null); }
  }
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setMessage(null); try { await fn(); } catch (e) { setMessage({ tone: "bad", text: e instanceof ApiError ? e.message : "Something went wrong. Please try again" }); } finally { setBusy(null); } };
  const payload = () => ({ productId: product.id, selection: effective, artwork: { kind: "design" as const, doc }, variableData: vars.length ? data : null });

  const save = () => { if (!signedIn) return toLogin(); void run("Saving", async () => {
    const title = name.trim() || `${product.name} ${shown.width} × ${shown.height}`, r = await api<{ id: string }>(savedId ? `/api/designs/${savedId}` : "/api/designs", savedId ? "PUT" : "POST", { ...payload(), name: title });
    setName(title); setSavedId(r.id); dirty.current = false; setMessage({ tone: "ok", text: "Saved to your account" });
  }); };
  const next = () => { if (!signedIn) return toLogin(); void run(order ? "Sending" : "Preparing", async () => {
    if (order) { await api(`/api/orders/${order.id}/proofs`, "POST", { artwork: payload().artwork, variableData: payload().variableData, message: note || undefined }); dirty.current = false; location.assign(order.back); return; }
    const r = await api<{ id: string }>("/api/orders", "POST", { ...payload(), reference: name.trim() || undefined }); dirty.current = false; localStorage.removeItem(draftKey); location.assign(`/checkout/${r.id}`);
  }); };
  const saveTemplate = () => void run("Saving", async () => { const title = name.trim(); if (!title) throw new ApiError("Name the design first", 422); await api("/api/admin/templates", "POST", { productId: product.id, name: title, selection: shown, doc, sampleRow: row ?? null }); setMessage({ tone: "ok", text: "Saved as a template" }); });

  const tabs: [Tab, string, typeof Type][] = [["templates", "Templates", LayoutTemplate], ["text", "Text", Type], ["image", "Images", ImagePlus], ["background", "Colour", PaintBucket], ...(config.variable ? [["list", "List", ListOrdered] as [Tab, string, typeof Type]] : []), ...(order ? [] : [["size", "Size", Ruler] as [Tab, string, typeof Type]])];
  const nextLabel = order ? `Send proof v${order.nextVersion}` : "Continue to checkout";

  const inspector = el && fonts && (
    <section aria-label="Selected element" className="grid gap-4">
      <div className="flex items-center justify-between"><h2 className="text-xl">{el.type === "text" ? "Edit text" : el.type === "image" ? "Edit image" : "Edit shape"}</h2>
        {/* The handlers read refs only when clicked, never while rendering. */}
        {/* eslint-disable-next-line react-hooks/refs */}
        <div className="flex gap-1">{([["Bring forward", ArrowUp, () => reorder(1)], ["Send back", ArrowDown, () => reorder(-1)], ["Duplicate", Copy, duplicate], ["Delete", Trash2, remove], ["Close", X, () => setPicked(null)]] as const).map(([label, Icon, fn]) => <button key={label} type="button" title={label} aria-label={label} onClick={fn} className="grid size-9 place-items-center rounded-md hover:bg-stock"><Icon className="size-[1.1rem]" /></button>)}</div></div>
      {el.type === "text" && <>
        <Field label="Words" hint={config.variable ? "Type {{name}} to fill it from a list" : undefined}>{(p) => <textarea {...p} ref={textBox} rows={2} className="field" value={el.text} maxLength={300} onChange={(e) => edit({ text: e.target.value })} />}</Field>
        <div><p className="label">Font</p><div className="grid grid-cols-2 gap-2">{FONT_IDS.map((f) => <FontButton key={f} id={f} on={el.font === f} fonts={fonts} pick={() => edit({ font: f })} />)}</div></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Size (pt)">{(p) => <NumberInput {...p} key={el.id} lazy value={el.maxPt} onChange={(n) => n >= 3 && n <= 1200 && edit({ maxPt: n, minPt: Math.min(el.minPt, n) })} />}</Field>
          <Field label="Smallest (pt)">{(p) => <NumberInput {...p} key={el.id} lazy value={el.minPt} onChange={(n) => n >= 3 && n <= el.maxPt && edit({ minPt: n })} />}</Field>
          <Field label="Letter spacing">{(p) => <input {...p} type="range" min={-50} max={300} step={5} value={el.tracking} onChange={(e) => edit({ tracking: +e.target.value, minTracking: Math.min(el.minTracking, +e.target.value) })} className="h-11 w-full accent-accent" />}</Field>
          <div><p className="label">Align</p><div className="flex gap-1">{([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([a, Icon]) => <button key={a} type="button" aria-label={`Align ${a}`} aria-pressed={el.align === a} onClick={() => edit({ align: a })} className={`grid size-11 place-items-center rounded-md border ${el.align === a ? "border-ink bg-ink text-white" : "border-edge hover:border-ink"}`}><Icon className="size-5" /></button>)}</div></div>
        </div>
        <label className="flex items-center gap-3 font-bold"><input type="checkbox" checked={el.fit} onChange={(e) => edit({ fit: e.target.checked })} className="size-5 accent-accent" />Shrink to fit the box</label>
        {(() => { const t = layoutText(el, fonts[el.font]!, row); return t.shrunk && !t.overflow ? <p className="text-sm text-soft">Now printing at {t.pt.toFixed(1)} pt{t.tracking !== el.tracking ? `, spacing ${t.tracking}` : ""} so it fits.</p> : null; })()}
      </>}
      {el.type !== "image" && !mono && <div><p className="label">Colour</p><Colours mono={mono} value={el.color} onPick={(c) => c && edit({ color: c })} /></div>}
      <Field label="Angle (degrees)">{(p) => <NumberInput {...p} key={el.id} lazy value={Math.round(el.rotation)} onChange={(n) => Number.isFinite(n) && n <= 360 && edit({ rotation: n })} />}</Field>
    </section>
  );

  const panel = (
    <>
      {tab === "templates" && (templates.length ? <div className="grid grid-cols-2 gap-3">{templates.map((t) => <button key={t.id} type="button" onClick={() => applyTemplate(t)} className="rounded-md bg-stock p-3 text-left hover:bg-well"><img src={t.art} alt="" className="h-28 w-full object-contain" /><b className="mt-2 block text-sm leading-tight">{t.name}</b></button>)}</div> : <p className="text-soft">No templates for this product yet. Start with some text.</p>)}
      {tab === "text" && <div className="grid gap-2"><button type="button" className="btn btn-main justify-start" onClick={() => addText("YOUR TEXT", 1.4)}><Type className="size-5" aria-hidden />Add a heading</button><button type="button" className="btn btn-line justify-start" onClick={() => addText("Add a line", 0.6)}>Add a smaller line</button>
        {config.variable && <><button type="button" className="btn btn-line justify-start" onClick={() => addText("{{name}}")}>Add a name from a list</button><button type="button" className="btn btn-line justify-start" onClick={() => addText("{{number}}", 1.8)}>Add a number from a list</button></>}</div>}
      {tab === "image" && <div className="grid gap-2"><input ref={imageInput} type="file" accept=".png,.jpg,.jpeg,.webp,.svg" className="sr-only" tabIndex={-1} aria-label="Choose an image" onChange={(e) => { const f = e.target.files?.[0]; if (f) void addImage(f); e.target.value = ""; }} />
        <button type="button" className="btn btn-main justify-start" disabled={Boolean(busy)} onClick={() => (signedIn ? imageInput.current?.click() : toLogin())}><ImagePlus className="size-5" aria-hidden />{signedIn ? "Upload a logo or photo" : "Sign up to add images"}</button><p className="text-sm text-soft">PNG, JPG, WebP or SVG.{mono ? " We convert it to one ink." : ""}</p>
        <button type="button" className="btn btn-line justify-start" onClick={() => addShape("rect")}><Square className="size-5" aria-hidden />Rectangle</button><button type="button" className="btn btn-line justify-start" onClick={() => addShape("ellipse")}><Circle className="size-5" aria-hidden />Circle</button></div>}
      {tab === "background" && <div className="grid gap-5"><p className="text-sm text-soft">Backgrounds run past the edge automatically, so there are never white slivers after cutting.</p>
        <div><p className="label">Background</p><Colours mono={mono} value={doc.background} none="None" onPick={(background) => commit({ ...doc, background })} /></div>
        {(["bandTop", "bandBottom"] as const).map((k) => <div key={k} className="grid gap-3 border-t border-line pt-4"><p className="font-bold">{k === "bandTop" ? "Top band" : "Bottom band"}</p><Colours mono={mono} value={doc[k]?.color ?? null} none="None" onPick={(color) => commit({ ...doc, [k]: color ? { mm: doc[k]?.mm ?? +(piece.h * 0.2).toFixed(1), color } : null })} />
          {doc[k] && <Field label={`Depth: ${doc[k]!.mm.toFixed(0)} mm`}>{(p) => <input {...p} type="range" min={1} max={piece.h} step={1} value={doc[k]!.mm} onChange={(e) => commit({ ...doc, [k]: { ...doc[k]!, mm: +e.target.value } })} className="w-full accent-accent" />}</Field>}</div>)}</div>}
      {tab === "list" && fonts && <CsvPanel doc={doc} fonts={fonts} data={data} onData={(d) => { setData(d); dirty.current = true; }} index={rowIndex} onIndex={setRowIndex} rowCount={order ? selection.quantity : undefined} />}
      {tab === "size" && <SelectionFields config={config} value={effective} onChange={changeSelection} lockQuantity={data && vars.length ? "Set by the rows in your list" : undefined} />}
    </>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible">
      <header className="flex items-center gap-2 border-b border-line bg-sheet px-3 py-2 sm:gap-3 sm:px-4">
        <Link href={order?.back ?? `/products/${product.id}?${toQuery(shown)}`} className="btn btn-line btn-sm">Back</Link>
        <h1 className="sr-only">Design {product.name}</h1>
        {order ? <p className="min-w-0 truncate font-bold">{order.number}, proof v{order.nextVersion}</p> : <input aria-label="Design name" className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1.5 font-bold hover:border-line focus:border-edge sm:max-w-72" placeholder="Name this design" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="grid size-10 place-items-center rounded-md hover:bg-stock disabled:opacity-35" aria-label="Undo" disabled={!past.length} onClick={undo}><Undo2 className="size-5" /></button>
          <button type="button" className="grid size-10 place-items-center rounded-md hover:bg-stock disabled:opacity-35" aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2 className="size-5" /></button>
          <button type="button" aria-pressed={preview} className={`btn btn-sm ${preview ? "bg-ink text-white" : "btn-line"}`} onClick={() => { setPreview(!preview); setPicked(null); }}><Eye className="size-4" aria-hidden /><span className="max-sm:sr-only">Proof view</span></button>
          {!order && <button type="button" className="btn btn-line btn-sm" disabled={Boolean(busy)} onClick={save}><Save className="size-4" aria-hidden /><span className="max-sm:sr-only">Save</span></button>}
          {isAdmin && !order && <button type="button" className="btn btn-line btn-sm max-lg:hidden" disabled={Boolean(busy)} onClick={saveTemplate}>Save as template</button>}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[5.25rem_19rem_minmax(0,1fr)_20rem]">
        <nav aria-label="Design tools" className="flex overflow-x-auto border-line bg-sheet max-lg:order-2 max-lg:border-y lg:flex-col lg:border-r">
          {tabs.map(([k, label, Icon]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); setPicked(null); }} className={`grid min-h-16 min-w-[4.6rem] flex-1 place-items-center content-center gap-1 text-sm font-bold lg:flex-none lg:py-4 ${tab === k ? "bg-ink text-white" : "hover:bg-stock"}`}><Icon className="size-5" aria-hidden />{label}</button>)}
        </nav>
        <div className="bg-sheet p-4 max-lg:order-3 lg:overflow-y-auto lg:border-r lg:border-line">{inspector ?? panel}</div>

        <main className="relative flex min-h-0 flex-col bg-well max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:order-1 max-lg:h-[46vh]">
          <div className="min-h-0 flex-1 p-2 sm:p-5">
            {failed ? <Notice tone="bad" role="alert">The fonts did not load. Check your connection and refresh the page.</Notice>
              : !fonts ? <p className="grid h-full place-items-center text-soft" role="status">Laying out the artboard…</p>
              : preview ? <div className="art mx-auto h-full" role="img" aria-label="Proof preview" dangerouslySetInnerHTML={{ __html: renderSvg(doc, piece, fonts, { mode: "proof", row, idPrefix: "pv", hrefFor: (id) => imageUrl(id, mono) }) }} />
              : <Canvas doc={doc} piece={piece} fonts={fonts} row={row} selected={picked} bad={bad} onSelect={setPicked} onChange={put} onEditText={() => setTimeout(() => textBox.current?.focus(), 30)} />}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-3 pb-3 text-sm max-lg:hidden"><span><i aria-hidden className="mr-1.5 inline-block w-5 border-t-2 border-dashed border-cyan align-middle" />Keep artwork inside</span><span><i aria-hidden className="mr-1.5 inline-block w-5 border-t-2 border-ink align-middle" />Cut edge</span><span>{piece.w} × {piece.h} mm</span></div>
          {!valid && <p role="alert" className="absolute inset-x-4 top-4 rounded-md bg-bad-wash px-3 py-2 text-center font-bold text-bad">That size is outside what this product allows</p>}
        </main>

        <aside aria-label="Checks and price" className="flex flex-col gap-5 bg-sheet p-4 max-lg:order-4 max-lg:border-t max-lg:border-line lg:overflow-y-auto lg:border-l lg:border-line">
          <section aria-label="Print check"><div className="flex items-baseline justify-between"><h2 className="text-xl">Print check</h2><span className={`font-bold ${errors.length ? "text-bad" : "text-ok"}`}>{fonts ? `${score} / 100` : ""}</span></div>
            <ul className="mt-3 grid gap-2 text-[0.95rem]" aria-live="polite">
              {fonts && !issues.length && <li className="flex gap-2 text-ok"><CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />Ready to print</li>}
              {issues.map((i, n) => <li key={n}><button type="button" className="flex w-full gap-2 text-left hover:underline" onClick={() => (i.elementId ? setPicked(i.elementId) : i.code === "data" ? (setTab("list"), setPicked(null)) : undefined)}>{i.level === "error" ? <CircleAlert className="mt-0.5 size-5 shrink-0 text-bad" aria-label="Must fix:" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" aria-label="Check:" />}<span>{i.message}</span></button></li>)}
            </ul></section>
          <section aria-label="Layers"><h2 className="text-xl">Layers</h2>{doc.elements.length ? <ul className="mt-2 max-h-52 overflow-auto">{[...doc.elements].reverse().map((e) => <li key={e.id}><button type="button" aria-pressed={e.id === picked} onClick={() => setPicked(e.id)} className={`flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left ${e.id === picked ? "bg-accent-wash font-bold text-accent-deep" : "hover:bg-stock"}`}>{e.type === "text" ? <Type className="size-4 shrink-0" aria-hidden /> : e.type === "image" ? <ImagePlus className="size-4 shrink-0" aria-hidden /> : <Square className="size-4 shrink-0" aria-hidden />}<span className="truncate">{e.type === "text" ? e.text.replace(/\n/g, " ") || "Empty text" : e.type === "image" ? "Image" : e.shape === "rect" ? "Rectangle" : "Circle"}</span></button></li>)}</ul> : <p className="mt-2 text-soft">Nothing here yet. Pick a template or add text.</p>}</section>
          <div className="mt-auto grid gap-3 border-t border-line pt-4 max-lg:sticky max-lg:bottom-0 max-lg:bg-sheet">
            {message && <Notice tone={message.tone} role={message.tone === "bad" ? "alert" : "status"}>{message.text}</Notice>}
            {order ? <Field label="Note about this version (optional)">{(p) => <input {...p} className="field" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />}</Field>
              : <div aria-live="polite"><p className="font-head text-4xl font-bold leading-none">{price ? formatMoney(price.gross, price.currency) : "–"}</p><p className="mt-1 text-sm text-soft">{price ? `${price.quantity.toLocaleString("en-GB")} at ${formatUnit(price.perUnitGross, price.currency)} each${price.delivery ? " before delivery" : ""}. Total includes VAT and ${price.delivery ? "" : "free "}delivery` : `Quantity must be ${config.quantity.min} to ${config.quantity.max.toLocaleString("en-GB")}`}</p></div>}
            <button type="button" className="btn btn-main w-full" disabled={Boolean(busy) || !fonts || errors.length > 0 || !valid || (!order && !price)} onClick={next}>{busy ? `${busy}…` : nextLabel}</button>
            {errors.length > 0 && <p className="text-sm text-soft">Fix {errors.length === 1 ? "the item" : `the ${errors.length} items`} in the print check to continue.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}

function FontButton({ id, on, fonts, pick }: { id: FontId; on: boolean; fonts: NonNullable<ReturnType<typeof useFonts>["fonts"]>; pick: () => void }) {
  const svg = useMemo(() => { const p = { shape: "rect" as const, w: 60, h: 14, bleed: 0, safe: 0, holes: [], mono: false, ground: "none" }; return renderSvg({ v: 1, background: null, bandTop: null, bandBottom: null, elements: [{ id: "f", type: "text", text: FONTS[id].label, font: id, color: "#000000", align: "left", maxPt: 26, minPt: 6, tracking: 0, minTracking: 0, fit: true, x: 30, y: 7, w: 58, h: 11, rotation: 0 }] }, p, fonts, { mode: "print" }).replace(/fill="#000000"/, 'fill="currentColor"'); }, [id, fonts]);
  return <button type="button" aria-label={FONTS[id].label} aria-pressed={on} onClick={pick} className={`h-11 rounded-md border px-2 py-2 ${on ? "border-ink bg-ink text-white" : "border-edge hover:border-ink"}`}><span aria-hidden className="art block h-full" dangerouslySetInnerHTML={{ __html: svg }} /></button>;
}
