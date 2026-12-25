import { route } from "@/lib/route";
import { pagination } from "@/lib/validations/common";
import { workflowSchema } from "@/lib/validations/workflow";
import { createWorkflow, listWorkflows } from "@/services/workflow.service";

export const GET = route(({ userId, query }) => listWorkflows(userId, pagination.parse(query)));
export const POST = route(({ userId, input }) => createWorkflow(userId, input), { body: workflowSchema, status: 201 });
