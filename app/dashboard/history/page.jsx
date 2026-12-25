import { TaskHistory } from "@/components/tasks/history";

export const metadata = { title: "History" };

export default async function Page({ searchParams }) {
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  return <TaskHistory key={search} initialSearch={search} />;
}
