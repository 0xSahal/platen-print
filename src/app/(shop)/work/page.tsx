import type { Metadata } from "next";
import Link from "next/link";
import { TemplateArt } from "@/components/art";
import { galleryItems, listDivisions } from "@/server/services/catalogue";

export const metadata: Metadata = { title: "Our work", description: "Sample prints by product family. Open any of them in the designer." };

export default async function Work({ searchParams }: PageProps<"/work">) {
  const { range } = await searchParams, [divisions, items] = await Promise.all([listDivisions(), galleryItems()]);
  const groups = divisions.filter((d) => !range || d.id === range).map((d) => ({ d, items: items.filter((t) => t.product.divisionId === d.id && t.product.active) })).filter((g) => g.items.length);
  const tab = (on: boolean) => `whitespace-nowrap rounded-md border px-4 py-2 font-bold ${on ? "border-ink bg-ink text-white" : "border-edge bg-sheet hover:border-ink"}`;
  return (
    <div className="wrap pt-6 sm:pt-10">
      <h1 className="text-[clamp(2.6rem,6vw,4.6rem)]">Our work</h1>
      <p className="mt-4 max-w-prose text-lg">Samples drawn by the same engine that makes the print files. Open one to make it yours.</p>
      <nav aria-label="Filter by range" className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-2"><Link href="/work" aria-current={!range ? "page" : undefined} className={tab(!range)}>Everything</Link>{divisions.map((d) => <Link key={d.id} href={`/work?range=${d.id}`} aria-current={range === d.id ? "page" : undefined} className={tab(range === d.id)}>{d.name}</Link>)}</nav>
      {groups.map(({ d, items }) => (
        <section key={d.id} aria-labelledby={`w-${d.id}`} className="mt-14"><h2 id={`w-${d.id}`} className="border-b border-edge pb-3 text-3xl">{d.name}</h2>
          <div className="mt-8 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{items.map((t) => <Link key={t.id} href={`/design/${t.productId}?template=${t.id}`} className="slot group"><div className="slot-art h-72"><TemplateArt product={t.product} t={t} className="h-full" /></div><b className="mt-5 block text-lg group-hover:text-accent">{t.name}</b><span className="text-soft">{t.product.config.materials.find((m) => m.id === t.material)?.label}, {t.width} × {t.height} mm</span></Link>)}</div></section>
      ))}
    </div>
  );
}
