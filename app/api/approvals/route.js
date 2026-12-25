import { route } from "@/lib/route";
import { listPendingApprovals } from "@/services/task.service";

export const GET = route(({ userId }) => listPendingApprovals(userId));
