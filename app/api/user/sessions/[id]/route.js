import { signOutSession } from "@/lib/auth";
import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";

export const DELETE = route(({ userId, params }) => signOutSession(userId, objectId.parse(params.id)));
