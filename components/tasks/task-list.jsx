import Link from "next/link";
import { dateTime, hostOf } from "@/lib/format";
import { TaskStatus } from "./status";

export function TaskList({ tasks }) {
  return (
    <ul className="divide-y rounded-md border bg-card">
      {tasks.map((task) => (
        <li key={task.id}>
          <Link href={`/dashboard/tasks/${task.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 outline-offset-[-2px] hover:bg-accent">
            <span className="min-w-0 flex-1 basis-60">
              <span className="block truncate font-bold">{task.title}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[dateTime(task.createdAt), hostOf(task.currentUrl)].filter(Boolean).join(", ")}
              </span>
            </span>
            <TaskStatus status={task.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
