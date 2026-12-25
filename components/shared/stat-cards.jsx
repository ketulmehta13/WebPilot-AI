"use client";

import { CircleCheck, Coins, ListChecks, Timer } from "lucide-react";
import CountUp from "@/components/react-bits/count-up";
import { Skeleton } from "@/components/ui/skeleton";

const Count = (props) => <CountUp duration={0.7} {...props} />;

function WorkingTime({ ms }) {
  if (ms == null) return "–";
  if (ms < 1000) return <Count to={Math.round(ms)} suffix=" ms" />;
  const seconds = Math.round(ms / 1000);
  return <>{seconds >= 60 && <><Count to={Math.floor(seconds / 60)} suffix=" min" /> </>}<Count to={seconds % 60} suffix=" s" /></>;
}

/** The four headline numbers of a period. `totals` is undefined while loading. */
export function StatCards({ totals, days }) {
  const finished = totals && totals.completed + totals.failed;
  const tokens = totals && totals.inputTokens + totals.outputTokens;
  const cards = [
    { icon: ListChecks, label: `Tasks in ${days} days`, value: totals && <Count to={totals.tasks} separator="," />, caption: totals && `${totals.completed.toLocaleString("en")} completed` },
    { icon: CircleCheck, label: "Success rate", value: finished ? <Count to={Math.round((100 * totals.completed) / finished)} suffix="%" /> : "–", caption: finished ? `of ${finished.toLocaleString("en")} that ran to the end` : "No finished tasks yet" },
    { icon: Timer, label: "Average working time", value: <WorkingTime ms={totals?.avgDurationMs} />, caption: "per task" },
    { icon: Coins, label: "Tokens used", value: totals && <Count to={tokens} separator="," format={tokens >= 10_000 ? "compact" : "standard"} />, caption: "read and written by the AI" },
  ];
  return (
    <dl aria-label={`Last ${days} days`} className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map(({ icon: Icon, label, value, caption }) => (
        <div key={label} className="panel p-4 sm:p-5">
          <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><Icon className="size-4 shrink-0 text-link" aria-hidden="true" />{label}</dt>
          {totals ? (
            <>
              <dd className="mt-3 text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px] sm:leading-9">{value}</dd>
              <dd className="mt-1 text-xs text-muted-foreground">{caption}</dd>
            </>
          ) : (
            <dd className="mt-3 space-y-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-3 w-28" /><span className="sr-only">Loading</span></dd>
          )}
        </div>
      ))}
    </dl>
  );
}
