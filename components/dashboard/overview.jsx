"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { Empty, LoadError, PageHeader, Rows } from "@/components/shared/states";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { isTerminal } from "@/lib/constants";
import { useLiveStore } from "@/store/live";

export function Overview() {
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource("/tasks?limit=10", { version: latest, interval: 10_000 });
  const active = data?.items.filter((t) => !isTerminal(t.status)) ?? [];
  const recent = data?.items.filter((t) => isTerminal(t.status)) ?? [];
  const start = <Button asChild><Link href="/dashboard/command"><Plus />New task</Link></Button>;

  return (
    <>
      <PageHeader title="Overview" action={start} />
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Rows />}
      {data?.total === 0 && (
        <Empty title="No tasks yet" action={start}>Describe something you would otherwise look up or click through yourself, and follow along while the agent does it.</Empty>
      )}
      {active.length > 0 && <section className="mb-8"><h2 className="mb-2 font-bold">In progress</h2><TaskList tasks={active} /></section>}
      {recent.length > 0 && (
        <section>
          <div className="mb-2 flex justify-between"><h2 className="font-bold">Recently finished</h2><Link href="/dashboard/history" className="text-sm underline underline-offset-2">All tasks</Link></div>
          <TaskList tasks={recent} />
        </section>
      )}
    </>
  );
}
