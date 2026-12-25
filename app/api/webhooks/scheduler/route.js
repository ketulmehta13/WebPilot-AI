import { signedRoute } from "@/lib/route";
import { tick } from "@/services/schedule.service";

export const maxDuration = 60;

export const POST = signedRoute(() => tick(), 1024);
