import { z } from "zod";
import { body, idParam, route } from "@/server/http";
import { addressField } from "@/server/fields";
import { deleteQuote, updateQuote } from "@/server/services/orders";

export const PATCH = route<{ id: string }>("user", async ({ req, params, user }) => {
  const o = await updateQuote(user, idParam(params), await body(req, z.object({ quantity: z.number().int().optional(), address: addressField.optional(), reference: z.string().trim().max(80).optional() })));
  return { price: o.price, quantity: o.selection.quantity };
});

export const DELETE = route<{ id: string }>("user", async ({ params, user }) => deleteQuote(user, idParam(params)));
