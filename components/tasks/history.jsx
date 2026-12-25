"use client";

import { History, Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { Empty, LoadError, PageHeader, Pager, Rows } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useResource } from "@/hooks/use-resource";
import { useLiveStore } from "@/store/live";
import { statusLabel } from "./status";
import { TaskList } from "./task-list";

const FILTERS = ["completed", "failed", "cancelled"];

export function TaskHistory({ initialSearch }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState(initialSearch);
  const search = useDeferredValue(q.trim());
  const filtered = search || status !== "all";
  const latest = useLiveStore((s) => s.latest);
  const query = new URLSearchParams({ page, ...(status !== "all" && { status }), ...(search && { q: search }) });
  const { data, error, loading, reload } = useResource(`/tasks?${query}`, { version: latest });

  return (
    <div className="stagger space-y-6">
      <PageHeader title="History" />
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 max-sm:basis-full">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search tasks" placeholder="Search tasks" value={q} maxLength={100} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="pl-9.5" />
        </div>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger aria-label="Filter by status" className="w-44 max-sm:w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">In progress</SelectItem>
            {FILTERS.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && loading && <Rows count={6} />}
      {data && (data.items.length ? <TaskList tasks={data.items} wide /> : (
        filtered
          ? <Empty title="No matching tasks" icon={Search}>Try another search or status.</Empty>
          : <Empty title="No tasks yet" icon={History} action={<Button asChild><Link href="/dashboard/command">Start your first task</Link></Button>}>Every task you run is kept here with its report.</Empty>
      ))}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </div>
  );
}
