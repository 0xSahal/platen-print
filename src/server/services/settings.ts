import { eq } from "drizzle-orm";
import { DEFAULT_TAX, type TaxSettings } from "@/engine/pricing";
import { getDb, schema } from "../db";

export async function getTax(): Promise<TaxSettings> {
  const row = await (await getDb()).query.settings.findFirst({ where: eq(schema.settings.key, "tax") });
  return { ...DEFAULT_TAX, ...(row?.value as Partial<TaxSettings> | undefined) };
}
export async function setTax(value: TaxSettings) {
  await (await getDb()).insert(schema.settings).values({ key: "tax", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}
