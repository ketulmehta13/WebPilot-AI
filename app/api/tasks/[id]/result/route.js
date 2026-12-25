import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { getResult } from "@/services/task.service";

export const GET = route(({ userId, params }) => getResult(userId, objectId.parse(params.id)));
