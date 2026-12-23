import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { TemplateArt } from "@/components/art";
import { RegMarks } from "@/components/ui";
import { calculatePrice, defaultSelection, formatUnit } from "@/engine/pricing";
import { getProduct, listDivisions } from "@/server/services/catalogue";
import { getTax } from "@/server/services/settings";

export const metadata: Metadata = { title: "Products", description: "Six print ranges. Every product is made to the size you need." };

export default async function Products() {
  await connection();
  const [divisions, tax] = await Promise.all([listDivisions(), getTax()]);
  return (
    <div className="wrap pt-6 sm:pt-10">
      <h1 className="text-[clamp(2.6rem,6vw,4.6rem)]">What are we making?</h1>
      <p className="mt-4 max-w-prose text-lg">Every product is made to the exact size you type in, so there is no list of sizes to scroll through.</p>
      <div className="mt-10 grid bg-sheet p-3 sm:p-7 md:grid-cols-2 lg:grid-cols-3">
        {await Promise.all(divisions.flatMap((d) => d.products.map(async (row, i) => {
          const p = await getProduct(row.id), t = p.templates[0], s = defaultSelection(p.config), price = calculatePrice(p.config, p.pricing, s, tax);
          return (
            <Link key={p.id} id={i === 0 ? d.id : undefined} href={`/products/${p.id}`} className="slot group relative flex flex-col border border-dashed border-edge/60 p-6">
              <RegMarks /><div className="slot-art mx-auto h-52 w-full">{t && <TemplateArt product={p} t={t} className="h-full" />}</div>
              <h2 className="mt-6 text-[1.75rem] group-hover:text-accent">{p.name}</h2><p className="mt-2 text-soft">{p.summary}</p>
              <p className="mt-auto pt-4 font-bold">{formatUnit(price.perUnitGross, tax.currency)} each for {s.quantity}, inc. VAT</p>
            </Link>
          );
        })))}
      </div>
    </div>
  );
}
