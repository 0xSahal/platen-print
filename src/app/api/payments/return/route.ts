import { NextResponse } from "next/server";
import { filesInBackground } from "@/server/background";
import { confirmStripe } from "@/server/services/payments";
import { route, siteUrl } from "@/server/http";

export const maxDuration = 300;
export const GET = route("public", async ({ req }) => {
  const id = await confirmStripe(new URL(req.url).searchParams.get("session_id") ?? "");
  await filesInBackground(id);
  return NextResponse.redirect(`${siteUrl()}/account/orders/${id}?paid=1`);
});
