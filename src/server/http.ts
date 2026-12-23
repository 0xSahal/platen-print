import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "./auth";
import type { User } from "./db/schema";
import { AppError, notFound } from "./errors";

type Ctx<P> = { params: Promise<P> };
type Args<P, U> = { req: Request; params: P; user: U; ip: string };

/** State-changing requests must come from our own pages (SameSite cookies are the first line, this is the second). */
function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD" || req.headers.get("authorization")) return;
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) throw new AppError(403, "This request came from another site");
}

function respond(e: unknown) {
  if (e instanceof AppError) return NextResponse.json({ error: e.message, fields: e.fields }, { status: e.status });
  if (e instanceof z.ZodError) {
    const fields = Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message]));
    return NextResponse.json({ error: e.issues[0]?.message ?? "Please check the form", fields }, { status: 422 });
  }
  if (e instanceof SyntaxError) return NextResponse.json({ error: "The request could not be read" }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong on our side. Please try again" }, { status: 500 });
}

/** Wraps every API route with authentication, role checks and consistent JSON errors. */
export function route<P = Record<string, never>>(auth: "public", fn: (a: Args<P, User | null>) => Promise<unknown>): (req: Request, ctx: Ctx<P>) => Promise<Response>;
export function route<P = Record<string, never>>(auth: "user" | "admin", fn: (a: Args<P, User>) => Promise<unknown>): (req: Request, ctx: Ctx<P>) => Promise<Response>;
export function route<P>(auth: "public" | "user" | "admin", fn: (a: never) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const user = await getUser();
      if (auth !== "public" && !user) throw new AppError(401, "Please log in to continue");
      if (auth === "admin" && user?.role !== "admin") throw new AppError(403, "You do not have access to this");
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
      const out = await fn({ req, params: await ctx.params, user, ip } as never);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) { return respond(e); }
  };
}

/** Postgres cannot store NUL characters or half an emoji, so they are dropped before validation. */
const storable = (_: string, v: unknown) => (typeof v === "string" ? v.replaceAll("\0", "").toWellFormed() : v);
export const body = async <T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> => {
  const text = await req.text();
  if (/"[^"]*\\u0000[^"]*"\s*:/.test(text)) throw new AppError(422, "That contains a character we cannot save");
  return schema.parse(JSON.parse(text, storable));
};
export const isUuid = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);

export const siteUrl = () => process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

/** Reads an `id` route segment, treating anything that is not a UUID as missing. */
export function idParam(p: { id: string }) { if (!isUuid(p.id)) throw notFound("That item"); return p.id; }

export const attachment = (name: string, type: string) => ({ "content-type": type, "content-disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "_")}"`, "cache-control": "private, no-store" });
export const file = (bytes: Uint8Array, type: string, name: string) => new Response(new Uint8Array(bytes), { headers: attachment(name, type) });
/** Previews are immutable, so the browser may keep them, but shared caches may not. */
export const image = (png: Uint8Array) => new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "private, max-age=86400" } });
