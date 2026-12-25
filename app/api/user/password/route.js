import { createSession } from "@/lib/auth";
import { route } from "@/lib/route";
import { changePasswordSchema } from "@/lib/validations/auth";
import { changePassword } from "@/services/user.service";

export const POST = route(
  async ({ userId, input, request }) => {
    await changePassword(userId, input);
    await createSession(userId, request.headers.get("user-agent"));
  },
  { body: changePasswordSchema, rateLimit: { name: "password", limit: 5, windowSeconds: 900 } },
);
