import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight } from "lucide-react";
import { TemplateArt } from "@/components/art";
import { QuickPrice } from "@/components/configurator";
import { MergeDemo } from "@/components/merge-demo";
import { ProofSlider } from "@/components/proof-slider";
import { RegMarks } from "@/components/ui";
import { outline, toD } from "@/engine/geometry";
import { calculatePrice, defaultSelection, formatUnit } from "@/engine/pricing";
import { holePaths, paintDoc, paintToSvg, pieceFor, renderSvg } from "@/engine/render";
import type { Product, Template } from "@/server/db/schema";
import { loadFonts } from "@/server/fonts";
import { getProduct, listDivisions } from "@/server/services/catalogue";
import { getTax } from "@/server/services/settings";

const pieceOf = (p: Product, t: Template) => pieceFor(p.config, { shape: t.shape as "rect", width: t.width, height: t.height, material: t.material ?? p.config.materials[0].id });

/** The artwork as it sits on the press sheet: bleed, crop marks and cut line. */
async function pressView(p: Product, t: Template) {
  const s = pieceOf(p, t), b = s.bleed, m = 7, art = paintDoc(t.doc, s, await loadFonts(), t.sampleRow ?? undefined).map((x) => paintToSvg(x, () => undefined)).join("");
  const crop = [[0, -1], [s.w, 1]].flatMap(([x, dx]) => [[0, -1], [s.h, 1]].map(([y, dy]) => `M${x + dx * (b + 1.5)} ${y}h${dx * m}M${x} ${y + dy * (b + 1.5)}v${dy * m}`)).join("");
  const pad = Math.max(s.w, s.h) * 0.03;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${s.w + 2 * pad} ${s.h + 2 * pad}" style="overflow:visible"><defs><clipPath id="press"><rect x="${-b}" y="${-b}" width="${s.w + 2 * b}" height="${s.h + 2 * b}"/></clipPath></defs><g clip-path="url(#press)">${art}</g><path d="${crop}" stroke="#14171a" stroke-width=".5"/><path d="${toD(outline(s.shape, s.w, s.h))}${holePaths(s).map(toD).join("")}" fill="none" stroke="#ff00a0" stroke-width=".9" stroke-dasharray="3 1.6"/></svg>`;
}

const NAMES: [string, string, string?][] = [["1046", "ANA"], ["1047", "PRIYA"], ["1048", "BARTHOLOMEW FITZWILLIAM", "Long name, so it was tightened and shrunk to fit its box."], ["1049", "ŁUKASZ"], ["7", "JO", "Short number, same artwork."]];

export default async function Home() {
  await connection();
  const [divisions, tax, race, mtb] = await Promise.all([listDivisions(), getTax(), getProduct("race-numbers"), getProduct("mtb-boards")]);
  const all = divisions.flatMap((d) => d.products), withTemplates = await Promise.all(all.map((p) => getProduct(p.id)));
  const bib = race.templates[0], board = mtb.templates[0], fonts = await loadFonts();
  const demo = bib ? NAMES.map(([number, name, note]) => ({ number, name, note, svg: renderSvg(bib.doc, pieceOf(race, bib), fonts, { mode: "proof", row: { number, name }, idPrefix: `m${number}` }) })) : [];

  return (
    <>
      <section className="wrap pb-20 pt-6 sm:pt-10">
        <div className="mb-9 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <h1 className="text-[clamp(2.9rem,7.4vw,6rem)] leading-[0.9]">Design it. Price it.<br />We press it.</h1>
          <div className="max-w-md pb-1">
            <p className="text-lg leading-relaxed">Pick a product, set the exact size and see the price straight away. Nothing prints until you approve the proof.</p>
            <div className="mt-5 flex flex-wrap gap-3"><Link href="/products" className="btn btn-main">Start a design<ArrowRight className="size-5" aria-hidden /></Link><a href="#price" className="btn btn-line">Get a price</a></div>
          </div>
        </div>

        {/* The product hub is a gang sheet: six equal slots nested on one press sheet. */}
        <nav aria-label="Product ranges" className="relative bg-sheet p-3 shadow-[0_22px_40px_-18px_rgb(20_23_26/0.35)] sm:p-7">
          <div className="grid grid-cols-2 lg:grid-cols-3">
            {divisions.map((d, i) => {
              const p = withTemplates.find((x) => x.divisionId === d.id), t = p?.templates[0];
              const price = p && calculatePrice(p.config, p.pricing, defaultSelection(p.config), tax);
              return (
                <Link key={d.id} href={d.products.length === 1 ? `/products/${d.products[0].id}` : `/products#${d.id}`} style={{ "--i": i } as React.CSSProperties} className="slot group relative flex flex-col border border-dashed border-edge/60 p-3 focus-visible:z-10 sm:p-6">
                  <RegMarks />
                  <div className="slot-art mx-auto h-32 w-full sm:h-56">{p && t && <TemplateArt product={p} t={t} className="h-full" />}</div>
                  <span className="mt-4 font-head text-xl font-bold leading-tight group-hover:text-accent sm:mt-6 sm:text-[1.75rem]">{d.name}</span>
                  <span className="mt-1 text-[0.95rem] text-soft">{d.summary}{price && <>. <b className="whitespace-nowrap text-ink">{formatUnit(price.perUnitGross, tax.currency)} each for {price.quantity}</b></>}</span>
                </Link>
              );
            })}
          </div>
          <div aria-hidden className="mt-5 flex h-3 gap-px sm:mt-7">{["#009fe3", "#66c5ee", "#c9005f", "#df669f", "#ffd500", "#ffe666", "#14171a", "#727476", "#d0d1d1"].map((c) => <i key={c} className="w-8 sm:w-14" style={{ background: c }} />)}</div>
        </nav>
      </section>

      <section id="price" className="scroll-mt-4 bg-ink py-20 text-white sm:py-24">
        <div className="wrap"><h2 className="mb-10 max-w-[16ch] text-[clamp(2.3rem,5vw,4rem)]">Know the price before you design.</h2>
          <QuickPrice tax={tax} products={all.map(({ id, name, config, pricing }) => ({ id, name, config, pricing }))} /></div>
      </section>

      {board && (
        <section className="wrap grid items-center gap-10 py-20 sm:py-28 lg:grid-cols-[1fr_1.25fr] lg:gap-16">
          <div>
            <h2 className="text-[clamp(2.3rem,5vw,4rem)]">Your proof and our print file are the same drawing.</h2>
            <p className="mt-6 max-w-prose text-lg leading-relaxed">One engine draws both. Drag the handle to see what the press adds after you approve: bleed around the edge, crop marks, and a cut line for the blade.</p>
            <p className="mt-4 max-w-prose text-lg leading-relaxed">Ask for changes as often as you need. Every version is kept, with a record of who approved which one.</p>
          </div>
          <ProofSlider proof={renderSvg(board.doc, pieceOf(mtb, board), fonts, { mode: "proof", row: board.sampleRow ?? undefined, idPrefix: "slider" })} print={await pressView(mtb, board)} />
        </section>
      )}

      {demo.length > 0 && (
        <section className="bg-well py-20 sm:py-28">
          <div className="wrap"><div className="mb-10 flex flex-wrap items-end justify-between gap-6"><h2 className="max-w-[17ch] text-[clamp(2.3rem,5vw,4rem)]">One spreadsheet in. A bib for everyone out.</h2><p className="max-w-sm text-lg">Works for race numbers, rider boards, name tags and awards. Pick a row.</p></div>
            <MergeDemo rows={demo} />
            <Link href="/products/race-numbers" className="btn btn-main mt-10">Set up race numbers<ArrowRight className="size-5" aria-hidden /></Link></div>
        </section>
      )}

      <section className="wrap pt-20 sm:pt-28">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6"><h2 className="text-[clamp(2.3rem,5vw,4rem)]">Off the press</h2><Link href="/work" className="link text-lg">See all our work</Link></div>
        <div className="grid grid-cols-2 items-end gap-x-6 gap-y-10 md:grid-cols-4">
          {withTemplates.flatMap((p) => p.templates.slice(1, 2).map((t) => ({ p, t }))).slice(0, 4).map(({ p, t }) => (
            <Link key={t.id} href={`/design/${p.id}?template=${t.id}`} className="slot group block"><div className="slot-art h-44 sm:h-60"><TemplateArt product={p} t={t} className="h-full" /></div><b className="mt-4 block group-hover:text-accent">{t.name}</b><span className="text-soft">{p.name}</span></Link>
          ))}
        </div>
      </section>
    </>
  );
}
