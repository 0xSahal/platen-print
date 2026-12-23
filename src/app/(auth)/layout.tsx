import { Logo } from "@/components/site-header";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col px-4 py-5 sm:px-8"><Logo /><main className="mx-auto my-auto w-full max-w-md py-10">{children}</main></div>;
}
