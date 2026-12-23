import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { body, idParam, route } from "@/server/http";

export const PATCH = route<{ id: string }>("admin", async ({ req, params, user }) => {
  const id = idParam(params), patch = await body(req, z.object({ role: z.enum(["customer", "admin"]).optional(), status: z.enum(["active", "suspended"]).optional() }).refine((p) => Object.keys(p).length, "Nothing to change"));
  if (id === user.id) throw new AppError(409, "You cannot change your own access. Ask another administrator");
  await (await getDb()).transaction(async (tx) => {
    const [u] = await tx.update(schema.users).set(patch).where(eq(schema.users.id, id)).returning();
    if (!u) throw notFound("That user");
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, id)); // new access applies at their next login
  });
});
