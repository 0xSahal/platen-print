import { z } from "zod";
import { rateLimit } from "@/server/auth";
import { body, route } from "@/server/http";
import { beginUpload } from "@/server/services/uploads";

export const POST = route("user", async ({ req, user }) => {
  const input = await body(req, z.object({ name: z.string().min(1).max(200), size: z.number().int().positive(), purpose: z.enum(["image", "artwork", "proof"]) }));
  await rateLimit(`upload:${user.id}`, 60, 60);
  return beginUpload(user, input);
});
