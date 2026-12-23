import { z } from "zod";
import { STAGES } from "@/engine/pipeline";
import { body, idParam, route } from "@/server/http";
import { moveStage } from "@/server/services/orders";

export const POST = route<{ id: string }>("admin", async ({ req, params, user, ip }) => {
  const { to, note } = await body(req, z.object({ to: z.enum(STAGES), note: z.string().trim().max(500).optional() }));
  await moveStage(idParam(params), to, { user, ip }, note || undefined);
});
