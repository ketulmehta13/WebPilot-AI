"use client";

import { AppWindow, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Empty, LoadError, PageHeader, Pager, Rows } from "@/components/shared/states";
import { TaskStatus } from "@/components/tasks/status";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { dateTime, hostOf } from "@/lib/format";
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
      {data?.items.length === 0 && <Empty title="No browser sessions" icon={AppWindow} action={<Button asChild><Link href="/dashboard/command">Start a task</Link></Button>}>A session appears here as soon as a task starts.</Empty>}
      {data?.items.length > 0 && (
        <ul className="panel divide-y overflow-hidden">
          {data.items.map((s) => (
            <li key={s.id}>
              <Link href={`/dashboard/tasks/${s.taskId}`} className="flex items-center gap-4 px-4 py-3 outline-offset-[-2px] transition-colors duration-150 hover:bg-muted sm:px-5">
                <Thumbnail taskId={s.taskId} screenshotId={s.screenshotId} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium max-sm:line-clamp-2 sm:truncate">{s.taskTitle}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{s.title || hostOf(s.url) || "No page open"}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground lg:hidden">{dateTime(s.startedAt)}</span>
                  <TaskStatus status={s.taskStatus} className="mt-2 sm:hidden" />
                </span>
                <span className="w-44 truncate text-[13px] text-muted-foreground max-xl:hidden">{hostOf(s.url)}</span>
                <span className="w-44 text-[13px] text-muted-foreground tabular-nums max-lg:hidden">{dateTime(s.startedAt)}</span>
                <span className="flex max-sm:hidden lg:w-32"><TaskStatus status={s.taskStatus} /></span>
                <ChevronRight className="size-4 text-muted-foreground max-sm:hidden" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </div>
  );
}
