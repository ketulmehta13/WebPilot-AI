"use client";

import { useDeferredValue, useState } from "react";
import { Empty, LoadError, PageHeader, Pager, Rows } from "@/components/shared/states";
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
  const latest = useLiveStore((s) => s.latest);
  const query = new URLSearchParams({ page, ...(status !== "all" && { status }), ...(search && { q: search }) });
  const { data, error, loading, reload } = useResource(`/tasks?${query}`, { version: latest });

  return (
    <>
      <PageHeader title="History" />
      <div className="mb-4 flex flex-wrap gap-3">
        <Input type="search" aria-label="Search tasks" placeholder="Search tasks" value={q} maxLength={100} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="max-w-sm flex-1 bg-card" />
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger aria-label="Filter by status" className="w-44 bg-card"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">In progress</SelectItem>
            {FILTERS.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && loading && <Rows count={6} />}
      {data && (data.items.length ? <TaskList tasks={data.items} /> : (
        <Empty title="No matching tasks">{search || status !== "all" ? "Try another search or status." : "Finished tasks will be listed here."}</Empty>
      ))}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </>
  );
}
