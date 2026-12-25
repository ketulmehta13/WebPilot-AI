"use client";

import Link from "next/link";
import { Empty, LoadError, Rows } from "@/components/shared/states";
import { TaskComposer } from "@/components/tasks/composer";
import { TaskStatus } from "@/components/tasks/status";
import { TaskList } from "@/components/tasks/task-list";
import { useResource } from "@/hooks/use-resource";
import { isTerminal } from "@/lib/constants";
import { compact, duration } from "@/lib/format";
import { useLiveStore } from "@/store/live";

const LINK = "text-sm font-medium text-link underline-offset-4 hover:underline";

function Numbers({ version }) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data } = useResource(`/analytics?days=30&timezone=${encodeURIComponent(timezone)}`, { version });
  const totals = data?.totals;
  const finished = totals && totals.completed + totals.failed;
  return (
    <section aria-label="Last 30 days" className="rounded-xl border bg-card p-5 shadow-panel">
      <div className="flex items-baseline justify-between"><h2 className="font-bold">Last 30 days</h2><Link href="/dashboard/analytics" className={LINK}>Analytics</Link></div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
        {[
          ["Tasks", totals && compact(totals.tasks)],
          ["Success rate", finished ? `${Math.round((100 * totals.completed) / finished)}%` : null],
          ["Average time", totals?.avgDurationMs ? duration(totals.avgDurationMs) : null],
          ["Tokens used", totals && compact(totals.inputTokens + totals.outputTokens)],
        ].map(([label, value]) => (
          <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-0.5 text-2xl font-bold">{value ?? "–"}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function InProgress({ tasks }) {
  return (
    <section aria-label="In progress" className="rounded-xl border bg-card p-5 shadow-panel">
      <h2 className="font-bold">In progress</h2>
      {tasks.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing is running right now.</p>}
      <ul className="mt-2 divide-y">
        {tasks.map((task) => (
          <li key={task.id}>
            <Link href={`/dashboard/tasks/${task.id}`} className="block py-3 hover:text-link">
              <span className="block truncate text-sm font-medium">{task.title}</span>
              <TaskStatus status={task.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Overview() {
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource("/tasks?limit=10", { version: latest, interval: 10_000 });
  const active = data?.items.filter((t) => !isTerminal(t.status)) ?? [];
  const recent = data?.items.filter((t) => isTerminal(t.status)).slice(0, 6) ?? [];

  return (
    <div className="space-y-8">
      <h1 className="sr-only">Overview</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <TaskComposer autoFocus={false} />
        <div className="space-y-5"><InProgress tasks={active} /><Numbers version={recent[0]?.id} /></div>
      </div>
      <section>
        <div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-bold">Recently finished</h2>{recent.length > 0 && <Link href="/dashboard/history" className={LINK}>All tasks</Link>}</div>
        {error && <LoadError error={error} onRetry={reload} />}
        {!data && !error && <Rows count={3} />}
        {data?.total === 0 && <Empty title="No tasks yet">Describe something above that you would otherwise look up or click through yourself, and follow along while the agent does it.</Empty>}
        {data?.total > 0 && recent.length === 0 && <p className="text-sm text-muted-foreground">Your finished tasks appear here.</p>}
        {recent.length > 0 && <TaskList tasks={recent} />}
      </section>
    </div>
  );
}
