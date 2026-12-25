import { notFound } from "next/navigation";
import { TaskView } from "@/components/tasks/task-view";
import { objectId } from "@/lib/validations/common";

export const metadata = { title: "Task" };

export default async function Page({ params }) {
  const id = objectId.safeParse((await params).id);
  if (!id.success) notFound();
  return <TaskView key={id.data} id={id.data} />;
}
