import { z } from "zod";
import { designDocSchema } from "@/engine/types";

/** Input rules shared by several API routes. */
export const emailField = z.string().trim().max(200).pipe(z.email("Enter a valid email address"));
export const passwordField = z.string().min(8, "Use at least 8 characters").max(200);
export const addressField = z.object({
  name: z.string().trim().min(2, "Who should we deliver to?").max(80),
  line1: z.string().trim().min(3, "Enter the street address").max(120),
  line2: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2, "Enter a town or city").max(80),
  postcode: z.string().trim().min(3, "Enter a postcode").max(12),
  country: z.string().trim().min(2, "Enter a country").max(60),
});
export const artworkField = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("design"), doc: designDocSchema }),
  z.object({ kind: z.literal("upload"), uploadId: z.uuid(), previewUploadId: z.uuid().optional() }),
]);
