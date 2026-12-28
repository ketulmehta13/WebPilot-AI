import { notFound } from "@/lib/errors";
import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { taskAction } from "@/lib/validations/task";
import { runTaskAction } from "@/services/task.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

/** POST /api/tasks/:id/(cancel|pause|resume|retry) */
export const POST = route(({ userId, params }) => {
  const action = taskAction.safeParse(params.action);
  if (!action.success) throw notFound("Action");
  return runTaskAction(userId, objectId.parse(params.id), action.data);
});
