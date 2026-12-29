import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { idempotencyKey } from "@/lib/validations/task";
import { runWorkflowSchema } from "@/lib/validations/workflow";
import { visitorOf } from "@/services/demo.service";
import { runWorkflow } from "@/services/workflow.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

export const POST = route(
  async ({ user, params, input, request }) =>
    runWorkflow(user, objectId.parse(params.id), input, idempotencyKey.parse(request.headers.get("idempotency-key") ?? undefined), { visitor: await visitorOf(request) }),
  { body: runWorkflowSchema, status: 201, rateLimit: { name: "create-task", limit: 20, windowSeconds: 600 } },
);
