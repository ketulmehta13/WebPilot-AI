"use client";

import { Hand, ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { Empty, LoadError, PageHeader, Rows } from "@/components/shared/states";
import { StatCards } from "@/components/shared/stat-cards";
import { TaskStatus } from "@/components/tasks/status";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useResource } from "@/hooks/use-resource";
import { isTerminal } from "@/lib/constants";
import { useLiveStore } from "@/store/live";

function Numbers({ version }) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error, reload } = useResource(`/analytics?days=30&timezone=${encodeURIComponent(timezone)}`, { version });
  if (error && !data) return <LoadError error={error} onRetry={reload} />;
  return <StatCards totals={data?.totals} days={30} />;
}

function Section({ title, action, children }) {
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-baseline justify-between"><h2 className="text-section">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function Waiting({ tasks }) {
  return (
    <ul className="panel divide-y ring-1 ring-warning/50">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-4 px-5 py-3.5">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning/12 text-warning-text"><Hand className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{task.title}</span>
            {task.currentAction && <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{task.currentAction}</span>}
          </span>
          <Button asChild size="sm"><Link href={`/dashboard/tasks/${task.id}`}>Review<span className="sr-only">: {task.title}</span></Link></Button>
        </li>
      ))}
    </ul>
  );
}

function Running({ tasks }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tasks.map((task) => (
        <li key={task.id}>
          <Link href={`/dashboard/tasks/${task.id}`} className="panel card-hover block p-5">
            <span className="flex items-center justify-between"><TaskStatus status={task.status} /><span className="text-xs text-muted-foreground tabular-nums">{task.progress}%</span></span>
            <span className="mt-3 block truncate text-sm font-medium">{task.title}</span>
            <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{task.currentAction ?? "Waiting to start"}</span>
            <Progress value={task.progress} aria-label={`Progress of ${task.title}`} className="mt-4 h-1.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What is going on right now. Tasks are started on the New task page. */
export function Overview() {
  const latest = useLiveStore((s) => s.latest);
  const options = { version: latest, interval: 10_000 };
  const { data, error, reload } = useResource("/tasks?limit=20", options);
  const { data: open } = useResource("/tasks?status=active&limit=20", options);
  const waiting = open?.items.filter((t) => t.status === "awaiting_approval") ?? [];
  const running = open?.items.filter((t) => t.status !== "awaiting_approval") ?? [];
  const recent = data?.items.filter((t) => isTerminal(t.status)).slice(0, 8) ?? [];
  const start = <Button asChild><Link href="/dashboard/command"><Plus />New task</Link></Button>;

  if (data?.total === 0) {
    return (
      <div className="stagger space-y-6">
        <PageHeader title="Overview" />
        <Empty title="No tasks yet" icon={ListChecks} action={start} className="py-20">Describe something you would otherwise look up or click through yourself, and follow along while the agent does it.</Empty>
      </div>
    );
  }
  return (
    <div className="stagger space-y-6">
      <PageHeader title="Overview" action={start} />
      {waiting.length > 0 && <Section title="Needs your approval"><Waiting tasks={waiting} /></Section>}
      {running.length > 0 && <Section title="Running now"><Running tasks={running} /></Section>}
      <Numbers version={recent[0]?.id} />
      <Section title="Recently finished" action={recent.length > 0 && <Link href="/dashboard/history" className="link text-[13px]">See all</Link>}>
        {error && <LoadError error={error} onRetry={reload} />}
        {!data && !error && <Rows />}
        {recent.length > 0 && <TaskList tasks={recent} />}
        {data && !recent.length && <Empty title="Nothing finished yet" className="py-8">Finished tasks and their reports are listed here.</Empty>}
      </Section>
    </div>
  );
}
