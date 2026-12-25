import { createSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { loginSchema } from "@/lib/validations/auth";
import { authenticate, publicUser } from "@/services/user.service";

export const POST = route(
  async ({ input, request }) => {
    // Also limit per account, so rotating IPs does not help guess one password.
    await enforceRateLimit("login-account", input.email, { limit: 10, windowSeconds: 900 });
    const user = await authenticate(input);
    await createSession(user._id, request.headers.get("user-agent"));
    return publicUser(user);
  },
  { auth: false, body: loginSchema, rateLimit: { name: "login-ip", limit: 30, windowSeconds: 900 } },
);
