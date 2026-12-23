import type { Metadata } from "next";
import { PasswordForm, ProfileForm } from "@/components/profile-form";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Profile" };
export default async function Settings() {
  const { name, email, company, phone, address } = await requireUser("/account/settings");
  return <><h1 className="mb-8 text-5xl">Your profile</h1><div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]"><ProfileForm user={{ name, email, company, phone, address }} /><PasswordForm /></div></>;
}
