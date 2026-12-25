import { route } from "@/lib/route";
import { createRealtimeToken } from "@/services/realtime.service";

export const GET = route(({ userId }) => createRealtimeToken(userId));
