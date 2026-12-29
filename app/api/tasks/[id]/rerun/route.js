import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { idempotencyKey } from "@/lib/validations/task";
import { visitorOf } from "@/services/demo.service";
import { rerunTask } from "@/services/task.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

export const POST = route(
  async ({ user, params, request }) =>
    rerunTask(user, objectId.parse(params.id), idempotencyKey.parse(request.headers.get("idempotency-key") ?? undefined), await visitorOf(request)),
  { status: 201, rateLimit: { name: "create-task", limit: 20, windowSeconds: 600 } },
);
