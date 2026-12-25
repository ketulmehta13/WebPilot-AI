import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { workflowSchema } from "@/lib/validations/workflow";
import { deleteWorkflow, getWorkflow, updateWorkflow } from "@/services/workflow.service";

export const GET = route(({ userId, params }) => getWorkflow(userId, objectId.parse(params.id)));
export const PUT = route(({ userId, params, input }) => updateWorkflow(userId, objectId.parse(params.id), input), {
  body: workflowSchema,
});
export const DELETE = route(({ userId, params }) => deleteWorkflow(userId, objectId.parse(params.id)));
