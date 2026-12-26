import { Ban, Check, ChevronDown, Eye, Hand, ListChecks, Scale, Search } from "lucide-react";
import Link from "next/link";
import { FlightPlan } from "@/components/marketing/flight-plan";
import { Reveal } from "@/components/marketing/reveal";
import { ApprovalScene, REPEAT_SCENES, SourcesScene, STEP_SCENES, WatchScene } from "@/components/marketing/scenes";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const SECTIONS = [["#how", "How it works"], ["#example", "Example"], ["#safety", "Safety"], ["#questions", "Questions"]];

const POINTS = [
  [WatchScene, "You watch it work", "Screenshots, the current page and every step appear while the task runs. Pause or cancel whenever you like."],
  [ApprovalScene, "It asks before it commits", "Buying, sending, submitting and deleting wait for your approval. Passwords and card details are never filled in."],
  [SourcesScene, "It shows its sources", "A separate agent checks the result against the pages it came from, and the report says what could not be confirmed."],
];

const STEPS = [
  ["Describe the result", "Write what you want in your own words. Add a start page if you have one in mind."],
  ["The agents make a plan", "A planner breaks the task into steps and decides what a good result looks like."],
  ["A browser does the work", "Every task gets its own browser. You see what it sees and can pause, cancel or answer a question."],
  ["You get a checked report", "A summary, a table you can download as CSV, and links to the pages that were used."],
];

const ASKS = [
  [Scale, "Compare", "“Compare the monthly prices of these three plans and list what each one includes.”"],
  [ListChecks, "Collect", "“Collect the titles of the 5 top stories.”"],
  [Search, "Look up", "“Find the opening hours of the museum on public holidays.”"],
  [Eye, "Keep an eye on", "“Check the price of this bike every weekday at 7:30 and show me what changed.”"],
];

// A real run of 25 December 2026 on a public practice shop.
const EXAMPLE = [["A Light in the …", "£51.77"], ["Tipping the Velvet", "£53.74"], ["Soumission", "£50.10"], ["Sharp Objects", "£47.82"], ["Sapiens: A Brief History …", "£54.23"]];

const RULES = [
  { title: "Does on its own", icon: Check, tone: "bg-good/12 text-good-text", items: ["Open pages and follow links", "Search, scroll and read", "Copy text and numbers into your table"] },
  { title: "Asks you first", icon: Hand, tone: "bg-warning/12 text-warning-text", items: ["Buying, booking and paying", "Sending messages and submitting forms", "Deleting, cancelling and signing up"] },
  { title: "Never does", icon: Ban, tone: "bg-destructive/12 text-destructive-text", items: ["Fill in passwords, card details or files", "Open private network addresses", "Leave the sites you allow, if you set a list"] },
];

const MORE = [
  ["Workflows", "Save a task with blanks to fill in, such as a product name, and run it again in two clicks."],
  ["Schedules", "Let a workflow run on the weekdays and at the time you choose, in your own time zone."],
  ["What changed", "Run the same task again and see which rows are new, different or gone."],
  ["Email", "Get a message when a scheduled task needs your approval or is finished."],
];

const QUESTIONS = [
  ["Which websites does it work on?", "Public websites that open in a normal Chromium browser. It does not sign in anywhere for you. Use it only on sites where you are allowed to automate tasks."],
  ["What happens if I don’t answer an approval request?", "The step is not carried out. The request expires after a day, and the task goes on without it."],
  ["Can the result be wrong?", "Yes. A second agent compares it with the pages, and values that do not appear on a page are marked. Check the linked sources before you rely on something important."],
  ["Which AI does it use?", "Google Gemini, Anthropic Claude or OpenAI, depending on what the operator of this server has set up. You can choose in Settings."],
  ["What is stored about me?", "Your account, your tasks and their results. You can download everything or delete your account in Settings at any time."],
];

function Heading({ children, text }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] leading-tight font-semibold">{children}</h2>
      {text && <p className="mt-3 text-muted-foreground">{text}</p>}
    </div>
  );
}

export default function Home() {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 md:px-6 xl:px-8">
        <header className="flex items-center justify-between py-5">
          <Logo />
          <nav aria-label="On this page" className="hidden gap-6 text-sm text-muted-foreground md:flex">
            {SECTIONS.map(([href, label]) => <a key={href} href={href} className="py-2 hover:text-foreground">{label}</a>)}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
          </div>
        </header>
        <main className="space-y-20 pb-20 md:space-y-28 md:pb-28">
          <div>
            <section className="grid items-center gap-10 py-12 lg:grid-cols-[5fr_6fr] lg:py-20">
              <div>
                <h1 className="text-[clamp(2.1rem,1.4rem+2.8vw,3.25rem)] leading-tight font-semibold">Give it a destination. It flies the browser.</h1>
                <p className="mt-5 max-w-prose text-lg text-muted-foreground">Describe a task on the web in plain language. WebPilot opens a real browser, does the clicking and reading, and brings back a checked report.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button asChild size="lg"><Link href="/register">Create an account</Link></Button>
                  <Button asChild size="lg" variant="outline"><a href="#example">See a real result</a></Button>
                </div>
              </div>
              <FlightPlan />
            </section>
            <Reveal as="section" aria-label="How it behaves" className="grid gap-4 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
              {POINTS.map(([Scene, title, text], i) => (
                <div key={title} className={cn("panel card-glow flex flex-col justify-between gap-6 p-6", !i && "lg:col-span-2 lg:row-span-2")}>
                  <div><h2 className="text-lg font-semibold">{title}</h2><p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{text}</p></div>
                  <Scene />
                </div>
              ))}
            </Reveal>
          </div>

          <section id="how" aria-label="How it works" className="scroll-mt-8">
            <Heading text="Small tasks take well under a minute. A long one may work for up to 15 minutes.">From a sentence to a report</Heading>
            <Reveal as="ol" className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="panel card-glow p-5">
                  {STEP_SCENES[i]}
                  <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs text-accent-foreground">{i + 1}</span>{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                </li>
              ))}
            </Reveal>
          </section>

          <section id="example" aria-label="Example" className="grid scroll-mt-8 items-start gap-10 lg:grid-cols-2">
            <div>
              <Heading text="If you can explain it to a person at a computer, you can ask for it here.">What you can ask for</Heading>
              <dl className="mt-6 divide-y">
                {ASKS.map(([Icon, kind, text]) => (
                  <div key={kind} className="grid grid-cols-[2.5rem_1fr] gap-x-4 py-4">
                    <dt className="col-start-2 font-semibold">{kind}</dt>
                    <dd className="col-start-2 mt-1 text-sm leading-relaxed text-muted-foreground">{text}</dd>
                    <dd aria-hidden="true" className="col-start-1 row-span-2 row-start-1 grid size-10 place-items-center rounded-xl bg-accent text-link"><Icon className="size-4" /></dd>
                  </div>
                ))}
              </dl>
            </div>
            <Reveal><figure className="panel card-glow p-5 sm:p-6">
              <div className="flex items-center justify-between"><p className="text-xs font-medium text-muted-foreground">Task</p><Badge tone="good"><Check className="size-3.5" aria-hidden="true" />Completed in 13 s</Badge></div>
              <p className="mt-1 font-medium">Collect the title and price of the first 5 books on the page</p>
              <Table className="mt-4">
                <TableHeader><TableRow><TableHead>Title</TableHead><TableHead className="text-right">Price</TableHead></TableRow></TableHeader>
                <TableBody>{EXAMPLE.map(([title, price]) => <TableRow key={title}><TableCell>{title}</TableCell><TableCell className="text-right tabular-nums">{price}</TableCell></TableRow>)}</TableBody>
              </Table>
              <figcaption className="mt-4 text-xs leading-relaxed text-muted-foreground">A real result from books.toscrape.com, a public practice shop. Long titles are shortened the way the page shows them.</figcaption>
            </figure></Reveal>
          </section>

          <section id="safety" aria-label="Safety" className="scroll-mt-8">
            <Heading text="These rules are fixed. Neither the AI nor a web page can switch them off.">You stay in charge</Heading>
            <Reveal className="mt-8 grid gap-4 md:grid-cols-3">
              {RULES.map(({ title, icon: Icon, tone, items }) => (
                <div key={title} className="panel card-glow p-6">
                  <h3 className="flex items-center gap-3 font-semibold"><span aria-hidden="true" className={cn("grid size-9 place-items-center rounded-xl", tone)}><Icon className="size-4" /></span>{title}</h3>
                  <ul className="mt-4 divide-y text-sm leading-relaxed text-muted-foreground">{items.map((item) => <li key={item} className="py-2.5 last:pb-0">{item}</li>)}</ul>
                </div>
              ))}
            </Reveal>
          </section>

          <section aria-label="For tasks that come back">
            <Heading text="Set something up once and let it run without you.">For tasks that come back</Heading>
            <Reveal className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {MORE.map(([title, text]) => (
                <div key={title} className="panel card-glow p-5">{REPEAT_SCENES[title]}<h3 className="mt-5 font-semibold">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p></div>
              ))}
            </Reveal>
          </section>

          <section id="questions" aria-label="Questions" className="grid scroll-mt-8 gap-8 lg:grid-cols-[2fr_3fr]">
            <Heading text="Short answers, including what it cannot do.">Questions people ask first</Heading>
            <div className="panel divide-y">
              {QUESTIONS.map(([question, answer]) => (
                <details key={question} className="group px-5 sm:px-6">
                  <summary className="flex list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">{question}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                  <p className="pb-5 text-sm leading-relaxed text-muted-foreground">{answer}</p>
                </details>
              ))}
            </div>
          </section>
        </main>
      </div>
      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-4 text-[13px] text-muted-foreground md:px-6 xl:px-8">
          <p>© 2026 WebPilot AI</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
            {[...SECTIONS, ["/login", "Sign in"]].map(([href, label]) => <Link key={href} href={href} className="py-1.5 transition-colors hover:text-foreground pointer-coarse:py-3">{label}</Link>)}
          </nav>
        </div>
      </footer>
    </>
  );
}
