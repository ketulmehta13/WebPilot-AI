import { AppWindow, Check, Hand, Images } from "lucide-react";
import Link from "next/link";
import { Logo } from "./logo";

const POINTS = [
  [AppWindow, "Runs in its own browser"],
  [Hand, "Asks before it buys or sends"],
  [Images, "Full history with screenshots"],
];

/** An illustration of the task page, not live data. */
function Preview() {
  return (
    <div aria-hidden="true" className="panel animate-fade-up w-full max-w-md overflow-hidden">
      <div className="flex items-center gap-1.5 border-b px-4 py-3">
        {[0, 1, 2].map((i) => <span key={i} className="size-2.5 rounded-full bg-input" />)}
        <span className="ml-3 flex-1 truncate rounded-md bg-muted px-3 py-1 font-mono text-xs text-muted-foreground">shop.example.com/bikes</span>
      </div>
      <ul className="space-y-3 p-5 text-sm">
        <li className="flex items-center gap-3"><Check className="size-4 text-good" />Opened the shop</li>
        <li className="flex items-center gap-3"><Check className="size-4 text-good" />Compared 12 bikes</li>
        <li className="flex items-center gap-3 rounded-xl bg-accent px-3 py-2.5 text-accent-foreground"><Hand className="size-4" /><span className="flex-1">Place the order?</span><span className="rounded-lg bg-primary-fill px-2.5 py-1 text-xs font-medium text-primary-foreground">Approve</span></li>
      </ul>
    </div>
  );
}

export function AuthFrame({ children }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[45fr_55fr]">
      <aside className="hero-glow sticky top-0 hidden h-dvh flex-col justify-between gap-8 overflow-hidden border-r p-10 lg:flex xl:p-14">
        <Link href="/" className="self-start"><Logo iconClassName="animate-float" /></Link>
        <div className="stagger">
          <p className="text-4xl leading-tight font-semibold tracking-tight text-balance">Your browser, on autopilot.</p>
          <p className="mt-3 max-w-md text-base text-muted-foreground">Describe a task, approve the risky steps, get the result.</p>
          <ul className="mt-7 space-y-3 text-sm font-medium">
            {POINTS.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3"><span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-accent text-link"><Icon className="size-4" /></span>{text}</li>
            ))}
          </ul>
        </div>
        <Preview />
      </aside>
      <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:px-8">
        <Link href="/" className="lg:hidden"><Logo iconClassName="animate-float" /></Link>
        <main className="my-auto w-full max-w-[400px] py-8"><div className="panel animate-fade-up p-6 sm:p-7">{children}</div></main>
      </div>
    </div>
  );
}
