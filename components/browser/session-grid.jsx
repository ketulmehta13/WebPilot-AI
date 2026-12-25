"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, LoadError, PageHeader, Pager, Rows } from "@/components/shared/states";
import { TaskStatus } from "@/components/tasks/status";
import { useResource } from "@/hooks/use-resource";
import { useLiveStore } from "@/store/live";
import { BrowserViewport } from "./viewport";

export function SessionGrid() {
  const [page, setPage] = useState(1);
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource(`/browser-sessions?page=${page}&limit=12`, { version: latest, interval: 5_000 });
  return (
    <>
      <PageHeader title="Browsers">Every task runs in its own browser, which is discarded when the task ends. Screenshots are kept for 14 days.</PageHeader>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Rows />}
      {data?.items.length === 0 && <Empty title="No browser sessions">A session appears here as soon as a task starts.</Empty>}
      <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((s) => (
          <li key={s.id}>
            <Link href={`/dashboard/tasks/${s.taskId}`} className="block space-y-2">
              <BrowserViewport taskId={s.taskId} screenshotId={s.screenshotId} url={s.url} title={s.title} />
              <span className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-bold">{s.taskTitle}</span>
                <TaskStatus status={s.taskStatus} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </>
  );
}
