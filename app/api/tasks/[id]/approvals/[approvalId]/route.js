import { z } from "zod";
import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { decisionSchema } from "@/lib/validations/task";
import { decideApproval } from "@/services/task.service";

const approvalId = z.string().regex(/^[\w-]{8,64}$/);

export const POST = route(
  ({ userId, params, input }) =>
    decideApproval(userId, objectId.parse(params.id), approvalId.parse(params.approvalId), input.decision),
  { body: decisionSchema },
);
