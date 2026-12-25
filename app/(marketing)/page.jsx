import Link from "next/link";
import { FlightPlan } from "@/components/marketing/flight-plan";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";

const POINTS = [
  ["You watch it work", "Screenshots, the current page and every step appear while the task runs. Pause or cancel whenever you like."],
  ["It asks before it commits", "Buying, sending, submitting and deleting wait for your approval. Passwords and card details are never filled in."],
  ["It shows its sources", "A separate agent checks the result against the pages it came from, and the report says what could not be confirmed."],
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
        </div>
      </header>
      <main>
        <section className="grid items-center gap-10 py-12 lg:grid-cols-[5fr_6fr] lg:py-20">
          <div>
            <h1 className="text-4xl leading-tight font-bold sm:text-5xl">Give it a destination. It flies the browser.</h1>
            <p className="mt-5 max-w-prose bg-background/85 text-lg text-muted-foreground shadow-[0_0_12px_8px] shadow-background/85">Describe a task on the web in plain language. WebPilot opens a real browser, does the clicking and reading, and brings back a checked report.</p>
            <Button asChild size="lg" className="mt-8"><Link href="/register">Create an account</Link></Button>
          </div>
          <FlightPlan />
        </section>
        <section aria-label="How it behaves" className="grid gap-4 pb-16 md:grid-cols-3">
          {POINTS.map(([title, text]) => (
            <div key={title} className="rounded-xl border border-outline bg-card p-6 shadow-panel"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p></div>
          ))}
        </section>
      </main>
    </div>
  );
}
