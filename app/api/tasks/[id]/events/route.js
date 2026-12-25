import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { listEventsSchema } from "@/lib/validations/task";
import { listEvents } from "@/services/task.service";

export const GET = route(({ userId, params, query }) =>
  listEvents(userId, objectId.parse(params.id), listEventsSchema.parse(query)),
);
