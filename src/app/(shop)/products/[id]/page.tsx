import type { Metadata } from "next";
import Link from "next/link";
import { TemplateArt } from "@/components/art";
import { Configurator } from "@/components/configurator";
import { orNotFound } from "@/server/page";
import { fromQuery } from "@/lib/selection";
import { getProduct } from "@/server/services/catalogue";
import { getTax } from "@/server/services/settings";

type Props = PageProps<"/products/[id]">;
export async function generateMetadata({ params }: Props): Promise<Metadata> { const p = await orNotFound(getProduct((await params).id)); return { title: p.name, description: p.summary }; }

export default async function ProductPage({ params, searchParams }: Props) {
  const [p, tax, q] = await Promise.all([orNotFound(getProduct((await params).id)), getTax(), searchParams]);
  const { id, name, config, pricing } = p;
  return (
    <div className="wrap pt-6 sm:pt-10">
      <div className="grid items-end gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div><h1 className="text-[clamp(2.6rem,6vw,4.6rem)]">{name}</h1><p className="mt-4 max-w-prose text-lg leading-relaxed">{p.description}</p></div>
        <div className="slot flex h-52 items-end justify-end gap-5 sm:h-64">{p.templates.slice(0, 3).map((t, i) => <div key={t.id} style={{ "--i": i } as React.CSSProperties} className={`slot-art h-full min-w-0 flex-1 ${i === 2 ? "hidden sm:block" : ""}`}><TemplateArt product={p} t={t} className="h-full" /></div>)}</div>
      </div>
      <section aria-labelledby="configure" className="mt-10 rounded-lg bg-sheet p-4 sm:p-8"><h2 id="configure" className="mb-6 text-3xl">Set it up</h2>
        <Configurator product={{ id, name, config, pricing }} tax={tax} initial={fromQuery(config, q)} /></section>
      {p.templates.length > 0 && (
        <section aria-labelledby="starts" className="mt-20"><h2 id="starts" className="text-4xl">Start from one of these</h2>
          <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">{p.templates.map((t) => <Link key={t.id} href={`/design/${id}?template=${t.id}`} className="slot group"><div className="slot-art h-60"><TemplateArt product={p} t={t} className="h-full" /></div><b className="mt-4 block text-lg group-hover:text-accent">{t.name}</b><span className="text-soft">{t.width} × {t.height} mm</span></Link>)}</div></section>
      )}
      <section aria-labelledby="files" className="mt-20 grid gap-8 border-t border-edge pt-10 md:grid-cols-[1fr_2fr]"><h2 id="files" className="text-4xl">Sending your own file?</h2>
        <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {[["File types", "PDF, SVG, AI or PNG, up to 40 MB."], ["Bleed", config.bleed ? `Extend colour ${config.bleed} mm past the edge on every side.` : "None needed. This product has no printed edge."], ["Safe margin", `Keep text at least ${config.safe} mm inside the edge.`], ["Resolution", `${config.dpi} dpi at full size for images.`], ["Smallest text", `${config.minPt} pt.`], ["Colour", config.colour === "mono" ? "One ink. We convert your artwork to solid black." : "Full colour, converted to CMYK for print."]].map(([k, v]) => <div key={k}><dt className="font-bold">{k}</dt><dd className="text-soft">{v}</dd></div>)}
        </dl></section>
    </div>
  );
}
