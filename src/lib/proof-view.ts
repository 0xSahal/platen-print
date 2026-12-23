import type { ProofView } from "@/components/proof-review";
import type { Proof } from "@/server/db/schema";
import { timeFmt } from "@/components/ui";

/** Only what the viewer needs: artwork documents and lists stay on the server. */
export const proofView = (p: Proof): ProofView => ({ id: p.id, version: p.version, status: p.status, message: p.message, date: timeFmt(p.createdAt), rows: p.variableData?.rows.map((r) => r.filter(Boolean).join(", ")) ?? null });
