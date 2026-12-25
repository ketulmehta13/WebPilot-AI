import Link from "next/link";
import { Logo } from "./logo";

export function AuthFrame({ children }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-7 px-4 py-8">
      <Link href="/" prefetch={false}><Logo iconClassName="animate-float" /></Link>
      <main className="panel animate-fade-up w-full max-w-[400px] p-6 sm:p-7">{children}</main>
    </div>
  );
}
