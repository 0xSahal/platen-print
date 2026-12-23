import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { User } from "./db/schema";
import { AppError } from "./errors";

const { users, sessions, passwordResets, rateLimits } = schema;
export const COOKIE = "platen_session";
const DAY = 86_400_000, SESSION_DAYS = 30;

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const kdf = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, bad) => scrypt(password, salt, 64, { N: 16384, r: 8, p: 2 }, (e, k) => (e ? bad(e) : ok(k))));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await kdf(password, salt)).toString("hex")}`;
}
async function verifyPassword(password: string, stored: string) {
  const [, salt, key] = stored.split("$");
  const expected = Buffer.from(key, "hex");
  return timingSafeEqual(expected, await kdf(password, Buffer.from(salt, "hex")));
}
/** Compared against when an email is unknown, so timing does not reveal which emails exist. */
const DUMMY = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

/** Fixed-window limiter kept in Postgres, so it holds across serverless instances. */
export async function rateLimit(key: string, max: number, minutes: number) {
  const db = await getDb(), resetAt = new Date(Date.now() + minutes * 60_000);
  const [row] = await db.insert(rateLimits).values({ key, count: 1, resetAt }).onConflictDoUpdate({
    target: rateLimits.key,
    set: {
      count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
      resetAt: sql`case when ${rateLimits.resetAt} < now() then excluded.reset_at else ${rateLimits.resetAt} end`,
    },
  }).returning();
  if (row.count > max) throw new AppError(429, "Too many attempts. Please wait a few minutes and try again");
}

export async function createSession(userId: string) {
  const db = await getDb(), token = randomBytes(32).toString("base64url");
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) });
  return token;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES, path: "/", maxAge: SESSION_DAYS * 86_400 });
}

export async function register(input: { email: string; name: string; password: string; company?: string }) {
  const db = await getDb();
  const [user] = await db.insert(users).values({ email: input.email.toLowerCase(), name: input.name, company: input.company || null, passwordHash: await hashPassword(input.password) })
    .onConflictDoNothing().returning();
  if (!user) throw new AppError(409, "An account with this email already exists", { email: "Already registered. Log in instead" });
  return user;
}

export async function login(email: string, password: string) {
  const db = await getDb();
  const user = await db.query.users.findFirst({ where: eq(sql`lower(${users.email})`, email.toLowerCase()) });
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY);
  if (!user || !ok) throw new AppError(401, "That email and password do not match");
  if (user.status === "suspended") throw new AppError(403, "This account is suspended. Contact us if you think this is a mistake");
  return user;
}

export async function logout() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await (await getDb()).delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  jar.delete(COOKIE);
}

/** Returns a reset token, or null for unknown emails. Callers must not reveal which. */
export async function createPasswordReset(email: string) {
  const db = await getDb();
  const user = await db.query.users.findFirst({ where: eq(sql`lower(${users.email})`, email.toLowerCase()) });
  if (!user || user.status !== "active") return null;
  const token = randomBytes(32).toString("base64url");
  await db.insert(passwordResets).values({ tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
  return { user, token };
}

export async function resetPassword(token: string, password: string) {
  const db = await getDb(), passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const [r] = await tx.update(passwordResets).set({ usedAt: new Date() })
      .where(and(eq(passwordResets.tokenHash, hashToken(token)), gt(passwordResets.expiresAt, new Date()), sql`${passwordResets.usedAt} is null`)).returning();
    if (!r) throw new AppError(400, "This reset link has expired or was already used. Request a new one");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, r.userId));
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.userId, r.userId), isNull(passwordResets.usedAt))); // older links stop working too
    await tx.delete(sessions).where(eq(sessions.userId, r.userId)); // sign out everywhere
  });
}

/** Changing the password signs out every other device, in case one of them is the reason for the change. */
export async function changePassword(user: User, current: string, next: string) {
  if (!(await verifyPassword(current, user.passwordHash))) throw new AppError(400, "Your current password is not right", { current: "Not right" });
  const db = await getDb(), token = await sessionToken();
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id));
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), token ? ne(sessions.tokenHash, hashToken(token)) : undefined));
}

/** Browsers send the cookie; a mobile app can send the same token as a bearer header. */
const sessionToken = async () => (await headers()).get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? (await cookies()).get(COOKIE)?.value;

/** The signed-in user. */
export const getUser = cache(async (): Promise<User | null> => {
  const token = await sessionToken();
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({ user: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date()), eq(users.status, "active")));
  return row?.user ?? null;
});

/** Page guards. API routes use the `auth` option in server/http.ts instead. */
export async function requireUser(next: string) { return (await getUser()) ?? redirect(`/login?next=${encodeURIComponent(next)}`); }
export async function requireAdmin(next = "/admin") {
  const user = await requireUser(next);
  if (user.role !== "admin") redirect("/account");
  return user;
}
