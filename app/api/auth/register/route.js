import { createSession } from "@/lib/auth";
import { route } from "@/lib/route";
import { registerSchema } from "@/lib/validations/auth";
import { publicUser, registerUser } from "@/services/user.service";

export const POST = route(
  async ({ input, request }) => {
    const user = await registerUser(input);
    await createSession(user._id, request.headers.get("user-agent"));
    return publicUser(user);
  },
  { auth: false, body: registerSchema, status: 201, rateLimit: { name: "register", limit: 10, windowSeconds: 3600 } },
);
