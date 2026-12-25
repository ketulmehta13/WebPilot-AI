import { Ban, Check, ChevronDown, Hand } from "lucide-react";
import Link from "next/link";
import { FlightPlan } from "@/components/marketing/flight-plan";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const SECTIONS = [["#how", "How it works"], ["#example", "Example"], ["#safety", "Safety"], ["#questions", "Questions"]];

const POINTS = [
  ["You watch it work", "Screenshots, the current page and every step appear while the task runs. Pause or cancel whenever you like."],
  ["It asks before it commits", "Buying, sending, submitting and deleting wait for your approval. Passwords and card details are never filled in."],
  ["It shows its sources", "A separate agent checks the result against the pages it came from, and the report says what could not be confirmed."],
];

const STEPS = [
  ["Describe the result", "Write what you want in your own words. Add a start page if you have one in mind."],
  ["The agents make a plan", "A planner breaks the task into steps and decides what a good result looks like."],
  ["A real browser does the work", "Every task gets its own browser. You see what it sees and can pause, cancel or answer a question."],
  ["You get a checked report", "A summary, a table you can download as CSV, and links to the pages that were used."],
];

const ASKS = [
  ["Compare", "“Compare the monthly prices of these three plans and list what each one includes.”"],
  ["Collect", "“Collect the titles of the 5 top stories.”"],
  ["Look up", "“Find the opening hours of the museum on public holidays.”"],
  ["Keep an eye on", "“Check the price of this bike every weekday at 7:30 and show me what changed.”"],
];

// A real run of 25 December 2026 on a public practice shop.
const EXAMPLE = [["A Light in the …", "£51.77"], ["Tipping the Velvet", "£53.74"], ["Soumission", "£50.10"], ["Sharp Objects", "£47.82"], ["Sapiens: A Brief History …", "£54.23"]];

const RULES = [
  { title: "Does on its own", icon: Check, tone: "text-good-text", items: ["Open pages and follow links", "Search, scroll and read", "Copy text and numbers into your table"] },
  { title: "Asks you first", icon: Hand, tone: "text-warning-text", items: ["Buying, booking and paying", "Sending messages and submitting forms", "Deleting, cancelling and signing up"] },
  { title: "Never does", icon: Ban, tone: "text-destructive-text", items: ["Fill in passwords, card details or files", "Open private network addresses", "Leave the sites you allow, if you set a list"] },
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
              <p className="mt-5 max-w-prose bg-background/85 text-lg text-muted-foreground shadow-[0_0_12px_8px] shadow-background/85">Describe a task on the web in plain language. WebPilot opens a real browser, does the clicking and reading, and brings back a checked report.</p>
              <Button asChild size="lg" className="mt-8"><Link href="/register">Create an account</Link></Button>
            </div>
            <FlightPlan />
          </section>
          <section aria-label="How it behaves" className="grid gap-4 md:grid-cols-3">
            {POINTS.map(([title, text]) => (
              <div key={title} className="panel p-6"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p></div>
            ))}
          </section>
        </div>

        <section id="how" aria-label="How it works" className="scroll-mt-8">
          <Heading text="Small tasks take well under a minute. A long one may work for up to 15 minutes.">From a sentence to a report</Heading>
          <ol className="panel mt-8 grid divide-y md:grid-cols-2 md:divide-y-0 lg:grid-cols-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="p-6">
                <span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{i + 1}</span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="example" aria-label="Example" className="grid scroll-mt-8 items-start gap-10 lg:grid-cols-2">
          <div>
            <Heading text="If you can explain it to a person at a computer, you can ask for it here.">What you can ask for</Heading>
            <dl className="mt-6 divide-y">
              {ASKS.map(([kind, text]) => (
                <div key={kind} className="grid gap-1 py-4 sm:grid-cols-[8.5rem_1fr] sm:gap-4"><dt className="text-sm font-semibold">{kind}</dt><dd className="text-sm leading-relaxed text-muted-foreground">{text}</dd></div>
              ))}
            </dl>
          </div>
          <figure className="panel p-5 sm:p-6">
            <p className="text-xs font-medium text-muted-foreground">Task</p>
            <p className="mt-1 font-medium">Collect the title and price of the first 5 books on the page</p>
            <Table className="mt-4">
              <TableHeader><TableRow><TableHead>Title</TableHead><TableHead className="text-right">Price</TableHead></TableRow></TableHeader>
              <TableBody>{EXAMPLE.map(([title, price]) => <TableRow key={title}><TableCell>{title}</TableCell><TableCell className="text-right tabular-nums">{price}</TableCell></TableRow>)}</TableBody>
            </Table>
            <figcaption className="mt-4 text-xs leading-relaxed text-muted-foreground">A real result from books.toscrape.com, a public practice shop. It took 13 seconds. Long titles are shortened the way the page shows them.</figcaption>
          </figure>
        </section>

        <section id="safety" aria-label="Safety" className="scroll-mt-8">
          <Heading text="These rules are fixed. Neither the AI nor a web page can switch them off.">You stay in charge</Heading>
          <div className="panel mt-8 grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
            {RULES.map(({ title, icon: Icon, tone, items }) => (
              <div key={title} className="p-6">
                <h3 className="flex items-center gap-2 font-semibold"><Icon className={`size-4 ${tone}`} aria-hidden="true" />{title}</h3>
                <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">{items.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="For tasks that come back">
          <Heading>For tasks that come back</Heading>
          <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {MORE.map(([title, text]) => (
              <div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</dd></div>
            ))}
          </dl>
        </section>

        <section id="questions" aria-label="Questions" className="grid scroll-mt-8 gap-8 lg:grid-cols-[2fr_3fr]">
          <Heading>Questions people ask first</Heading>
          <div className="panel divide-y">
            {QUESTIONS.map(([question, answer]) => (
              <details key={question} className="group px-5 sm:px-6">
                <summary className="flex list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">{question}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                <p className="pb-5 text-sm leading-relaxed text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-label="Get started" className="hero-glow panel px-6 py-14 text-center">
          <h2 className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] leading-tight font-semibold">Try it with something small</h2>
          <p className="mx-auto mt-3 max-w-md text-balance text-muted-foreground">Ask for the top stories of a news site and watch how it gets there.</p>
          <Button asChild size="lg" className="mt-7"><Link href="/register">Create an account</Link></Button>
        </section>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t py-6 text-sm text-muted-foreground">
        <span>WebPilot AI</span>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
          {SECTIONS.map(([href, label]) => <a key={href} href={href} className="py-2 hover:text-foreground pointer-coarse:py-3">{label}</a>)}
          <Link href="/login" className="py-2 hover:text-foreground pointer-coarse:py-3">Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
