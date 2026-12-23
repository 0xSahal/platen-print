import { after } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "./db";
import { generateFiles } from "./services/files";

/** Starts print-file generation once the response has been sent, if the job has an approved proof. */
export async function filesInBackground(orderId: string) {
  const o = await (await getDb()).query.orders.findFirst({ where: eq(schema.orders.id, orderId), columns: { approvedProofId: true, filesReadyAt: true } });
  if (o?.approvedProofId && !o.filesReadyAt) after(() => generateFiles(orderId).catch((e) => console.error("Print files", orderId, e)));
}
