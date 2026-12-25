"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { Empty, LoadError, PageHeader, Rows } from "@/components/shared/states";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { isTerminal } from "@/lib/constants";
import { compact, duration } from "@/lib/format";
import { useLiveStore } from "@/store/live";

function Numbers({ version }) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data } = useResource(`/analytics?days=30&timezone=${encodeURIComponent(timezone)}`, { version });
  const totals = data?.totals;
  const finished = totals && totals.completed + totals.failed;
  return (
    <dl aria-label="Last 30 days" className="mb-10 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-outline bg-border shadow-panel lg:grid-cols-4">
      {[
        ["Tasks in 30 days", totals && compact(totals.tasks)],
        ["Success rate", finished ? `${Math.round((100 * totals.completed) / finished)}%` : null],
        ["Average working time", totals?.avgDurationMs ? duration(totals.avgDurationMs) : null],
        ["Tokens used", totals && compact(totals.inputTokens + totals.outputTokens)],
      ].map(([label, value]) => (
        <div key={label} className="bg-card p-5"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-bold">{value ?? "–"}</dd></div>
      ))}
    </dl>
  );
}

export function Overview() {
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource("/tasks?limit=10", { version: latest, interval: 10_000 });
  const active = data?.items.filter((t) => !isTerminal(t.status)) ?? [];
  const recent = data?.items.filter((t) => isTerminal(t.status)) ?? [];
  const start = <Button asChild><Link href="/dashboard/command"><Plus />New task</Link></Button>;

  return (
    <>
      <PageHeader title="Overview" action={data?.total > 0 && start} />
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Rows />}
      {data?.total === 0 && (
        <Empty title="No tasks yet" action={start}>Describe something you would otherwise look up or click through yourself, and follow along while the agent does it.</Empty>
      )}
      {data?.total > 0 && <Numbers version={recent[0]?.id} />}
      {active.length > 0 && <section className="mb-10"><h2 className="mb-3 text-lg font-semibold">In progress</h2><TaskList tasks={active} /></section>}
      {recent.length > 0 && (
        <section>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Recently finished</h2><Link href="/dashboard/history" className="text-sm text-link underline-offset-4 hover:underline">See all</Link></div>
          <TaskList tasks={recent} />
        </section>
      )}
    </>
  );
}
