import Link from "next/link";
import { DateTime } from "@/components/shared/date-time";
import { hostOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TaskStatus } from "./status";

/** Column headings for a wide list. Hidden on phones, where each row is a card. */
export function ListHead({ columns }) {
  return (
    <div aria-hidden="true" className="flex gap-4 border-b px-5 py-2.5 text-xs font-medium text-muted-foreground max-md:hidden">
      {columns.map(([label, className]) => <span key={label} className={className}>{label}</span>)}
    </div>
  );
}
export const COLUMNS = { main: "min-w-0 flex-1", site: "w-44 truncate max-lg:hidden", date: "w-40", status: "w-32" };
export const rowClass = "flex items-center gap-4 px-5 py-3.5 -outline-offset-2 transition-colors duration-150 hover:bg-muted";

/** A table from 768 px on, cards below. */
export function TaskList({ tasks }) {
  return (
    <div className="md:panel md:overflow-hidden">
      <ListHead columns={[["Task", COLUMNS.main], ["Site", COLUMNS.site], ["Created", COLUMNS.date], ["Status", COLUMNS.status]]} />
    <ul className="max-md:space-y-3 md:divide-y">
      {tasks.map((task) => {
        const date = <DateTime value={task.createdAt} />;
        const host = hostOf(task.currentUrl);
        return (
          <li key={task.id} className="max-md:panel max-md:overflow-hidden">
            <Link href={`/dashboard/tasks/${task.id}`} className={cn(rowClass, "max-md:flex-col max-md:items-start max-md:gap-2.5")}>
              <span className={cn(COLUMNS.main, "max-md:w-full")}>
                <span className="block text-sm font-medium max-md:line-clamp-2 md:truncate">{task.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground md:hidden">{date}{host && ` · ${host}`}</span>
              </span>
              <span className={cn(COLUMNS.site, "text-[13px] text-muted-foreground")}>{host}</span>
              <span className={cn(COLUMNS.date, "text-[13px] text-muted-foreground tabular-nums max-md:hidden")}>{date}</span>
              <span className="shrink-0 md:w-32"><TaskStatus status={task.status} /></span>
            </Link>
          </li>
        );
      })}
    </ul>
    </div>
  );
}
