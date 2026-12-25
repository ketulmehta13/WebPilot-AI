import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { dateTime, hostOf } from "@/lib/format";
import { TaskStatus } from "./status";

/** `wide`: date and site get columns of their own when there is room. */
export function TaskList({ tasks, wide }) {
  return (
    <ul className="panel divide-y overflow-hidden">
      {tasks.map((task) => {
        const date = dateTime(task.createdAt);
        const host = hostOf(task.currentUrl);
        return (
          <li key={task.id}>
            <Link href={`/dashboard/tasks/${task.id}`} className="flex items-center gap-4 px-5 py-3.5 outline-offset-[-2px] transition-colors duration-150 hover:bg-muted">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{task.title}</span>
                <span className={wide ? "mt-0.5 block truncate text-xs text-muted-foreground lg:hidden" : "mt-0.5 block truncate text-xs text-muted-foreground"}>{[date, host].filter(Boolean).join(" · ")}</span>
              </span>
              {wide && <span className="w-48 truncate text-[13px] text-muted-foreground max-lg:hidden">{host}</span>}
              {wide && <span className="w-44 text-[13px] text-muted-foreground tabular-nums max-lg:hidden">{date}</span>}
              <span className={wide ? "flex justify-end lg:w-32 lg:justify-start" : "contents"}><TaskStatus status={task.status} /></span>
              {wide && <ChevronRight className="size-4 text-muted-foreground max-sm:hidden" aria-hidden="true" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
