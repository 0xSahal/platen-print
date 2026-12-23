import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm, SwitchLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Log in" };
export default async function Login({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams, to = typeof next === "string" ? next : null, q = to ? `?next=${encodeURIComponent(to)}` : "";
  return (<><h1 className="mb-6 text-5xl">Log in</h1>
    <AuthForm endpoint="/api/auth/login" submit="Log in" next={to} inputs={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }, { name: "password", label: "Password", type: "password", autoComplete: "current-password" }]}
      footer={<div className="grid gap-1"><SwitchLink text="New here?" href={`/signup${q}`} label="Create an account" /><Link href="/forgot" className="link w-fit">Forgot your password?</Link></div>} /></>);
}
