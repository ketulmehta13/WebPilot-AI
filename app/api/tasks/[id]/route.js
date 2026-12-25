import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { deleteTask, getTaskDetail } from "@/services/task.service";

export const GET = route(({ userId, params }) => getTaskDetail(userId, objectId.parse(params.id)));
export const DELETE = route(({ userId, params }) => deleteTask(userId, objectId.parse(params.id)));
