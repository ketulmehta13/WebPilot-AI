import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { scheduleSchema } from "@/lib/validations/workflow";
import { removeSchedule, setSchedule } from "@/services/schedule.service";

export const PUT = route(({ userId, params, input }) => setSchedule(userId, objectId.parse(params.id), input), { body: scheduleSchema });
export const DELETE = route(({ userId, params }) => removeSchedule(userId, objectId.parse(params.id)));
