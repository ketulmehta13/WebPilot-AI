import { createSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { clientIp, route } from "@/lib/route";
import { loginSchema } from "@/lib/validations/auth";
import { authenticate, publicUser } from "@/services/user.service";

export const POST = route(
  async ({ input, request }) => {
    // Per account and address, so a stranger cannot easily lock someone out, plus a cap for distributed guessing.
    await enforceRateLimit("login-pair", `${input.email}:${clientIp(request)}`, { limit: 10, windowSeconds: 900 });
    await enforceRateLimit("login-account", input.email, { limit: 100, windowSeconds: 900 });
    const user = await authenticate(input);
    await createSession(user._id, request.headers.get("user-agent"));
    return publicUser(user);
  },
  { auth: false, body: loginSchema, rateLimit: { name: "login-ip", limit: 30, windowSeconds: 900 } },
);
