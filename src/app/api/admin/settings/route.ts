import { z } from "zod";
import { body, route } from "@/server/http";
import { setTax } from "@/server/services/settings";

export const PUT = route("admin", async ({ req }) => setTax(await body(req, z.object({ currency: z.enum(["GBP", "EUR", "USD", "INR"]), vatPct: z.number().min(0).max(40), deliveryPence: z.number().int().min(0).max(100_000), freeDeliveryFrom: z.number().int().min(0).max(100_000_000) }))));
