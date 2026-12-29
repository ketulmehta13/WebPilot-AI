import { route } from "@/lib/route";
import { demoStatus } from "@/services/demo.service";

export const GET = route(({ user, request }) => demoStatus(user, request));
