import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/shared/auth-frame";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }) {
  if (await getCurrentUser()) redirect("/dashboard");
  return <AuthFrame>{children}</AuthFrame>;
}
