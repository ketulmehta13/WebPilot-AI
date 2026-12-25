"use client";

import { AppWindow } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DateTime } from "@/components/shared/date-time";
import { Empty, LoadError, PageHeader, Pager, Rows } from "@/components/shared/states";
import { TaskStatus } from "@/components/tasks/status";
import { COLUMNS, ListHead, rowClass } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { hostOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useLiveStore } from "@/store/live";

function Thumbnail({ taskId, screenshotId }) {
  const [failed, setFailed] = useState(null);
  return (
    <span className="grid aspect-[8/5] w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground shadow-hairline sm:w-32">
      {screenshotId && failed !== screenshotId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/tasks/${taskId}/screenshots/${screenshotId}`} alt="" loading="lazy" onError={() => setFailed(screenshotId)} className="size-full object-cover object-top" />
      ) : <AppWindow className="size-5" aria-hidden="true" />}
    </span>
  );
}

export function SessionGrid() {
  const [page, setPage] = useState(1);
  const latest = useLiveStore((s) => s.latest);
  const { data, error, reload } = useResource(`/browser-sessions?page=${page}&limit=12`, { version: latest, interval: 5_000 });
  return (
    <div className="stagger space-y-6">
      <PageHeader title="Browsers">Every task runs in its own browser, which is discarded when the task ends. Screenshots are kept for 14 days.</PageHeader>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Rows />}
      {data?.items.length === 0 && <Empty title="No browser sessions" icon={AppWindow} action={<Button asChild><Link href="/dashboard/command">Start your first task</Link></Button>}>A session appears here as soon as a task starts.</Empty>}
      {data?.items.length > 0 && (
        <div className="md:panel md:overflow-hidden">
          <ListHead columns={[["Browser", COLUMNS.main], ["Site", COLUMNS.site], ["Started", COLUMNS.date], ["Status", COLUMNS.status]]} />
          <ul className="max-md:space-y-3 md:divide-y">
            {data.items.map((s) => (
              <li key={s.id} className="max-md:panel max-md:overflow-hidden">
                <Link href={`/dashboard/tasks/${s.taskId}`} className={rowClass}>
                  <Thumbnail taskId={s.taskId} screenshotId={s.screenshotId} />
                  <span className={COLUMNS.main}>
                    <span className="block text-sm font-medium max-md:line-clamp-2 md:truncate">{s.taskTitle}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{s.title || hostOf(s.url) || "No page open"}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground md:hidden"><DateTime value={s.startedAt} /></span>
                    <TaskStatus status={s.taskStatus} className="mt-2 md:hidden" />
                  </span>
                  <span className={cn(COLUMNS.site, "text-[13px] text-muted-foreground")}>{hostOf(s.url)}</span>
                  <span className={cn(COLUMNS.date, "text-[13px] text-muted-foreground tabular-nums max-md:hidden")}><DateTime value={s.startedAt} /></span>
                  <span className={cn(COLUMNS.status, "max-md:hidden")}><TaskStatus status={s.taskStatus} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </div>
  );
}
