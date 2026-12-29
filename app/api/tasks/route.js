import { route } from "@/lib/route";
import { createTaskSchema, idempotencyKey, listTasksSchema } from "@/lib/validations/task";
import { visitorOf } from "@/services/demo.service";
import { createTask, listTasks } from "@/services/task.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

export const GET = route(({ userId, query }) => listTasks(userId, listTasksSchema.parse(query)));

export const POST = route(
  async ({ user, input, request }) =>
    createTask(user, input, idempotencyKey.parse(request.headers.get("idempotency-key") ?? undefined), await visitorOf(request)),
  { body: createTaskSchema, status: 201, rateLimit: { name: "create-task", limit: 20, windowSeconds: 600 } },
);
