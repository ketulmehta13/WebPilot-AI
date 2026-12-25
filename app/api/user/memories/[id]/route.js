import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { deleteMemory } from "@/services/user.service";

export const DELETE = route(({ userId, params }) => deleteMemory(userId, objectId.parse(params.id)));
