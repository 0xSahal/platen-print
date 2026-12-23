/** The production pipeline. One place defines the stages and what may follow what. */
export const STAGES = ["quote", "order", "artwork", "proof", "production", "completed"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_INFO: Record<Stage, { label: string; customer: string }> = {
  quote: { label: "Quote", customer: "Saved and waiting for payment" },
  order: { label: "Order", customer: "Paid. We are getting started" },
  artwork: { label: "Artwork", customer: "Our team is preparing your artwork" },
  proof: { label: "Proof", customer: "Your proof is ready for approval" },
  production: { label: "Production", customer: "Approved and being made" },
  completed: { label: "Completed", customer: "Finished and on its way" },
};

export interface Gate { paid: boolean; proofPending: boolean; proofApproved: boolean; filesReady: boolean }

/** Returns null when the move is allowed, or the reason it is blocked. */
export function blockedReason(from: Stage, to: Stage, g: Gate): string | null {
  if (from === to) return "The job is already at this stage";
  if (from === "completed") return "Completed jobs are closed. Reorder to run it again";
  if (to === "quote") return "A paid job cannot go back to a quote";
  if (from === "quote" || !g.paid) return "The customer has not paid yet";
  if (to === "order") return "A job moves out of Order as soon as it is paid";
  if (to === "proof" && !g.proofPending) return "Issue a proof first";
  if (to === "production" && !g.proofApproved) return "The customer has not approved a proof yet";
  if (to === "completed" && from !== "production") return "Only jobs in production can be completed";
  if (to === "completed" && !g.filesReady) return "The print files have not finished generating";
  return null;
}
