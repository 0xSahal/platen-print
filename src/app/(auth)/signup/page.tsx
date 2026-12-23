import type { Metadata } from "next";
import { AuthForm, SwitchLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create an account" };
export default async function Signup({ searchParams }: PageProps<"/signup">) {
  const { next } = await searchParams, to = typeof next === "string" ? next : null;
  return (<><h1 className="mb-3 text-5xl">Create an account</h1><p className="mb-6 text-lg text-soft">{to?.startsWith("/design") ? "Your design is saved on this device. Sign up and carry on where you left off." : "Keep your designs, proofs and orders in one place."}</p>
    <AuthForm endpoint="/api/auth/signup" submit="Create account" next={to} inputs={[{ name: "name", label: "Your name", autoComplete: "name" }, { name: "email", label: "Email", type: "email", autoComplete: "email" }, { name: "company", label: "Business or club", autoComplete: "organization", optional: true }, { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 8 characters" }]}
      footer={<SwitchLink text="Already have one?" href={`/login${to ? `?next=${encodeURIComponent(to)}` : ""}`} label="Log in" />} /></>);
}
