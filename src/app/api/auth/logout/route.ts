import { logout } from "@/server/auth";
import { route } from "@/server/http";

export const POST = route("public", async () => { await logout(); });
