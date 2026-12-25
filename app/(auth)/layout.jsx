import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/shared/logo";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }) {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-4 py-8">
      <Link href="/"><Logo /></Link>
      <main className="my-auto py-10"><div className="rounded-xl border border-outline bg-card p-6 shadow-panel">{children}</div></main>
    </div>
  );
}
