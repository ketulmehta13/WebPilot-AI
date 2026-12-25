import { listSessions, signOutOthers } from "@/lib/auth";
import { route } from "@/lib/route";

export const GET = route(({ userId }) => listSessions(userId));
export const DELETE = route(({ userId }) => signOutOthers(userId));
