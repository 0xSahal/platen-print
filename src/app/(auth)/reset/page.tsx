import type { Metadata } from "next";
import { AuthForm, SwitchLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };
export default async function Reset({ searchParams }: PageProps<"/reset">) {
  const { token } = await searchParams;
  return (<><h1 className="mb-6 text-5xl">Choose a new password</h1>
    <AuthForm endpoint="/api/auth/reset" submit="Save password" done="Password changed. You have been signed out everywhere." extra={{ token: typeof token === "string" ? token : "" }} inputs={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 8 characters" }]} footer={<SwitchLink text="Ready?" href="/login" label="Log in" />} /></>);
}
