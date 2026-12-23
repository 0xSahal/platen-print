import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { addressField } from "@/server/fields";
import { deleteQuote, updateQuote } from "@/server/services/orders";
import { closePayment } from "@/server/services/payments";

export const PATCH = route<{ id: string }>("user", async ({ req, params, user }) => {
  const id = idParam(params), patch = await body(req, z.object({ quantity: z.number().int().optional(), address: addressField.optional(), reference: z.string().trim().max(80).optional() }));
  if (patch.quantity !== undefined) await closePayment(user, id);
  const o = await updateQuote(user, id, patch);
  return { price: o.price, quantity: o.selection.quantity };
});

export const DELETE = route<{ id: string }>("user", async ({ params, user }) => { const id = idParam(params); await closePayment(user, id); await deleteQuote(user, id); });
