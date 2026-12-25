import { AuthForm } from "@/components/shared/auth-form";

export const metadata = { title: "Sign in" };

export default function Page() {
  return <AuthForm mode="login" />;
}
