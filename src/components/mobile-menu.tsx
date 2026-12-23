"use client";
import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";

export function MobileMenu({ links }: { links: (readonly [string, string])[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="btn btn-line size-11 px-0" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="absolute inset-x-4 top-full grid gap-1 rounded-lg bg-sheet p-3 shadow-[0_18px_40px_rgb(20_23_26/0.22)]">
          {links.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="rounded-md px-3 py-3 text-lg font-bold hover:bg-stock">{label}</Link>)}
          <Link href="/products" onClick={() => setOpen(false)} className="btn btn-main mt-2">Start a design</Link>
        </nav>
      )}
    </div>
  );
}
