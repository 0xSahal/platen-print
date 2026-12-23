"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="wrap grid min-h-dvh content-center py-16"><h1 className="text-5xl">That did not load.</h1><p className="mt-4 max-w-prose text-lg">Something went wrong on our side. Your orders and saved designs are safe.</p><button type="button" className="btn btn-main mt-7 w-fit" onClick={reset}>Try again</button></main>;
}
