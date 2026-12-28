import { signedRoute } from "@/lib/route";
import { tick } from "@/services/schedule.service";

export const maxDuration = 180; // Quick mode works on after the answer is sent

export const POST = signedRoute(() => tick(), 1024);
