import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { setArchived } from "@/server/services/orders";

export const POST = route<{ id: string }>("admin", async ({ req, params }) => setArchived(idParam(params), (await body(req, z.object({ archived: z.boolean() }))).archived));
