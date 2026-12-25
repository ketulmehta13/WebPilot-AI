import Link from "next/link";
import { Logo } from "./logo";

export function AuthFrame({ children }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-4 py-8">
      <Link href="/"><Logo /></Link>
      <main className="my-auto py-10"><div className="rounded-xl border border-outline bg-card p-6 shadow-panel">{children}</div></main>
    </div>
  );
}
