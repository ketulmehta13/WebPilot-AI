import { destroySession } from "@/lib/auth";
import { route } from "@/lib/route";

export const POST = route(destroySession, { auth: false });
