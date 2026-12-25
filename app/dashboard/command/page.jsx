import { PageHeader } from "@/components/shared/states";
import { TaskComposer } from "@/components/tasks/composer";

export const metadata = { title: "New task" };

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New task" />
      <TaskComposer />
    </div>
  );
}
