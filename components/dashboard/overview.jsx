"use client";

import Link from "next/link";
import { Empty, LoadError, PageHeader, Rows } from "@/components/shared/states";
import { StatCards } from "@/components/shared/stat-cards";
import { TaskComposer } from "@/components/tasks/composer";
import { TaskList } from "@/components/tasks/task-list";
import { useResource } from "@/hooks/use-resource";
import { isTerminal } from "@/lib/constants";
import { useLiveStore } from "@/store/live";

function Numbers({ version }) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, reload } = useResource(`/analytics?days=30&timezone=${encodeURIComponent(timezone)}`, { version });
  if (error && !data) return <LoadError error={error} onRetry={reload} />;
  return <StatCards totals={data?.totals} days={30} />;
}

export function Overview() {
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource("/tasks?limit=10", { version: latest, interval: 10_000 });
  const active = data?.items.filter((t) => !isTerminal(t.status)) ?? [];
  const recent = data?.items.filter((t) => isTerminal(t.status)).slice(0, 6) ?? [];

  return (
    <div className="stagger space-y-6">
      <PageHeader title="Overview" />
      <Numbers version={recent[0]?.id} />
      {active.length > 0 && <section><h2 className="mb-3 text-[17px] font-semibold">In progress</h2><TaskList tasks={active} /></section>}
      <div className="grid items-start gap-6 xl:grid-cols-[3fr_2fr]">
        <section className="min-w-0"><h2 className="mb-3 text-[17px] font-semibold">Start a new task</h2><TaskComposer compact /></section>
        <section className="min-w-0">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold">Recently finished</h2>
            {recent.length > 0 && <Link href="/dashboard/history" className="text-[13px] text-link underline-offset-4 hover:underline">See all</Link>}
          </div>
          {error && <LoadError error={error} onRetry={reload} />}
          {!data && !error && <Rows count={3} />}
          {recent.length > 0 && <TaskList tasks={recent} />}
          {data && !recent.length && <Empty title={active.length ? "Nothing finished yet" : "No tasks yet"} className="py-8">Finished tasks and their reports are listed here.</Empty>}
        </section>
      </div>
    </div>
  );
}
