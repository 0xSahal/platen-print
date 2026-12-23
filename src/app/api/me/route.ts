import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { body, route } from "@/server/http";
import { addressField } from "@/server/fields";

export const PATCH = route("user", async ({ req, user }) => {
  const input = await body(req, z.object({ name: z.string().trim().min(2, "Enter your name").max(80), company: z.string().trim().max(120).nullable(), phone: z.string().trim().max(30).nullable(), address: addressField.nullable() }));
  await (await getDb()).update(schema.users).set(input).where(eq(schema.users.id, user.id));
});
