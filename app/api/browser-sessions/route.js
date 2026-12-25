import { route } from "@/lib/route";
import { pagination } from "@/lib/validations/common";
import { listBrowserSessions } from "@/services/task.service";

export const GET = route(({ userId, query }) => listBrowserSessions(userId, pagination.parse(query)));
