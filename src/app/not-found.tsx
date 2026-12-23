import Link from "next/link";
import { Logo } from "@/components/site-header";

export default function NotFound() {
  return <main className="wrap flex min-h-dvh flex-col py-5"><Logo /><div className="my-auto max-w-xl py-16"><h1 className="text-6xl">This page is not on the sheet.</h1><p className="mt-5 text-lg">The link may be old, or it may belong to another account.</p><div className="mt-7 flex flex-wrap gap-3"><Link href="/products" className="btn btn-main">See all products</Link><Link href="/account" className="btn btn-line">Your orders</Link></div></div></main>;
}
