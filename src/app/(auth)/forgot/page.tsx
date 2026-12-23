import type { Metadata } from "next";
import { AuthForm, SwitchLink } from "@/components/auth-form";

export const metadata: Metadata = { title: "Reset your password" };
export default function Forgot() {
  return (<><h1 className="mb-3 text-5xl">Reset your password</h1><p className="mb-6 text-lg text-soft">We will email you a link that works for one hour.</p>
    <AuthForm endpoint="/api/auth/forgot" submit="Send the link" done="If that email has an account, a reset link is on its way." inputs={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} footer={<SwitchLink text="Remembered it?" href="/login" label="Log in" />} /></>);
}
