import { route } from "@/lib/route";
import { resetPasswordSchema } from "@/lib/validations/auth";
import { resetPassword } from "@/services/account.service";

export const POST = route(({ input }) => resetPassword(input), {
  auth: false, body: resetPasswordSchema, rateLimit: { name: "reset", limit: 10, windowSeconds: 900 },
});
