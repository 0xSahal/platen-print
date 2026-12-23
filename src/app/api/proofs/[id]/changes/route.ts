import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { requestChanges } from "@/server/services/orders";

export const POST = route<{ id: string }>("user", async ({ req, params, user, ip }) => {
  const { note } = await body(req, z.object({ note: z.string().trim().min(5, "Tell us what to change").max(1000) }));
  await requestChanges(idParam(params), { user, ip }, note);
});
