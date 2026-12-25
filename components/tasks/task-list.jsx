import Link from "next/link";
import { dateTime, hostOf } from "@/lib/format";
import { TaskStatus } from "./status";

export function TaskList({ tasks }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border border-outline bg-card shadow-panel">
      {tasks.map((task) => (
        <li key={task.id}>
          <Link href={`/dashboard/tasks/${task.id}`} className="flex items-center gap-4 px-5 py-4 outline-offset-[-2px] transition-colors duration-150 hover:bg-accent/60">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{task.title}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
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
