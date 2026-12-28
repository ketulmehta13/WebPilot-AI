import { signedRoute } from "@/lib/route";
import { heartbeatSchema } from "@/lib/validations/heartbeat";
import { recordHeartbeat } from "@/services/runner.service";
import { tick } from "@/services/schedule.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

export const POST = signedRoute(async (body) => {
  await recordHeartbeat(heartbeatSchema.parse(body));
  return tick();
}, 1024);
