import { Check, FileText, Hand, Link2, Mail, MousePointer2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Small drawings of the app for the landing page. The text next to each one says the same, so screen readers skip them.

function Scene({ className, children }) {
  return <div aria-hidden="true" className={cn("overflow-hidden rounded-xl border bg-background text-[13px] select-none", className)}>{children}</div>;
}

function WindowBar({ children }) {
  return (
    <div className="flex items-center gap-3 border-b bg-muted px-3 py-2">
      <span className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-input" />)}</span>
      <span className="min-w-0 truncate rounded-md bg-background px-2.5 py-0.5 font-mono text-xs text-muted-foreground">{children}</span>
    </div>
  );
}

const LOG = ["Opened books.toscrape.com", "Read the book list", "Copied 5 titles and prices"];

/** The live view: the page on the left, the steps on the right. */
export function WatchScene() {
  return (
    <Scene>
      <WindowBar>books.toscrape.com</WindowBar>
      <div className="grid sm:grid-cols-[3fr_2fr]">
        <div className="relative grid grid-cols-4 gap-3 p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={cn("space-y-1.5 rounded-lg p-2", i < 5 ? "bg-accent ring-1 ring-primary/50" : "bg-muted")}>
              <div className={cn("h-12 rounded lg:h-28", i < 5 ? "bg-primary/25" : "bg-input/60")} />
              <div className="h-1.5 rounded-full bg-input" /><div className="h-1.5 w-1/2 rounded-full bg-input" />
            </div>
          ))}
          <MousePointer2 className="absolute top-[70%] left-[20%] size-5 fill-foreground text-background" />
        </div>
        <div className="flex flex-col gap-3 border-t p-4 sm:border-t-0 sm:border-l">
          <Badge tone="active"><span className="dot-running" />Running</Badge>
          <ul className="space-y-2.5">
            {LOG.map((line) => <li key={line} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-good-text" />{line}</li>)}
            <li className="flex items-center gap-2 text-muted-foreground"><span className="mx-0.5 size-2.5 shrink-0 rounded-full border-2 border-primary" />Checking the result</li>
          </ul>
        </div>
      </div>
    </Scene>
  );
}

const pill = "rounded-lg px-3 py-1.5 text-xs font-semibold";

export function ApprovalScene() {
  return (
    <Scene className="p-4 ring-1 ring-warning/40">
      <p className="flex items-center gap-2 text-xs font-semibold text-warning-text"><Hand className="size-3.5" />Approval needed</p>
      <p className="mt-1.5 font-medium">Press “Place order”</p>
      <div className="mt-3 flex gap-2"><span className={cn(pill, "bg-primary-fill text-white")}>Approve</span><span className={cn(pill, "border")}>Reject</span></div>
    </Scene>
  );
}

export function SourcesScene() {
  return (
    <Scene className="space-y-2.5 p-4">
      <Badge tone="good"><Check className="size-3.5" />Verified</Badge>
      <p className="flex items-center gap-2 text-link"><Link2 className="size-3.5 shrink-0" />All products</p>
    </Scene>
  );
}

const PLAN = [["Open the shop", true], ["Read the book list", true], ["Compare with the page", false]];
const step = "grid h-32 content-center px-4";

export const STEP_SCENES = [
  <Scene key="ask" className={step}><p className="leading-relaxed">Collect the title and price of the first 5 books<span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-primary" /></p></Scene>,
  <Scene key="plan" className={step}>
    <ul className="space-y-2">{PLAN.map(([text, done]) => <li key={text} className="flex items-center gap-2"><span className={cn("grid size-4 shrink-0 place-items-center rounded", done ? "bg-primary-fill text-white" : "border border-input")}>{done && <Check className="size-3" />}</span>{text}</li>)}</ul>
  </Scene>,
  <Scene key="browse" className="h-32">
    <WindowBar>books.toscrape.com</WindowBar>
    <div className="relative space-y-2 p-4"><div className="h-2 w-2/3 rounded-full bg-input" /><div className="h-2 w-1/2 rounded-full bg-input" /><div className="h-6 w-20 rounded-md bg-primary/25 ring-1 ring-primary/50" /><MousePointer2 className="absolute bottom-1 left-20 size-5 fill-foreground text-background" /></div>
  </Scene>,
  <Scene key="report" className={step}>
    <p className="flex items-center gap-2 font-medium"><FileText className="size-4 text-link" />5 rows collected</p>
    <p className="mt-3 flex flex-wrap gap-2"><Badge tone="good">Verified</Badge><Badge>CSV</Badge></p>
  </Scene>,
];

const repeat = "grid h-28 content-center px-4";
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** By title of the card they belong to. */
export const REPEAT_SCENES = {
  Workflows: <Scene className={repeat}><p className="leading-loose">Find the price of <span className="rounded-md bg-accent px-2 py-1 font-medium text-accent-foreground whitespace-nowrap ring-1 ring-primary/40">product</span> in three shops</p></Scene>,
  Schedules: (
    <Scene className={cn(repeat, "gap-3")}>
      <p className="flex gap-1">{DAYS.map((day, i) => <span key={i} className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold", i < 5 ? "bg-primary-fill text-white" : "bg-secondary text-secondary-foreground")}>{day}</span>)}</p>
      <p className="text-muted-foreground">Weekdays at 7:30</p>
    </Scene>
  ),
  "What changed": (
    <Scene className={cn(repeat, "gap-1.5")}>
      {[["New", "good", "Gamma bike"], ["Changed", "warning", "Alpha bike"], ["Gone", "bad", "Beta bike"]].map(([label, tone, name]) => <p key={label} className="flex items-center gap-3"><Badge tone={tone} className="w-20 justify-center py-0.5">{label}</Badge>{name}</p>)}
    </Scene>
  ),
  Email: (
    <Scene className={repeat}>
      <p className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-link"><Mail className="size-4" /></span><span><span className="block font-medium">Your task is finished</span><span className="block text-xs text-muted-foreground">Morning headlines</span></span></p>
    </Scene>
  ),
};

