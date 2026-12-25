import { route } from "@/lib/route";
import { verifyEmailSchema } from "@/lib/validations/auth";
import { verifyEmail } from "@/services/account.service";

export const POST = route(({ input }) => verifyEmail(input), {
  auth: false, body: verifyEmailSchema, rateLimit: { name: "verify", limit: 20, windowSeconds: 900 },
});
