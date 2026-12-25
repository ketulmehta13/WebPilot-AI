import Link from "next/link";
import { dateTime, hostOf } from "@/lib/format";
import { TaskStatus } from "./status";

export function TaskList({ tasks }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tasks.map((task) => (
        <li key={task.id}>
          <Link href={`/dashboard/tasks/${task.id}`} className="flex h-full min-h-32 flex-col justify-between gap-6 rounded-xl border bg-card p-5 shadow-panel transition-colors hover:border-primary">
            <TaskStatus status={task.status} />
            <span className="min-w-0">
              <span className="line-clamp-2 font-medium break-words">{task.title}</span>
              <span className="mt-1 block truncate text-xs text-muted-foreground">
                {[dateTime(task.createdAt), hostOf(task.currentUrl)].filter(Boolean).join(", ")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
