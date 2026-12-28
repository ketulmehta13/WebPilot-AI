import { after } from "next/server";
import { createSession } from "@/lib/auth";
import { route } from "@/lib/route";
import { registerSchema } from "@/lib/validations/auth";
import { sendVerification } from "@/services/account.service";
import { publicUser, registerUser } from "@/services/user.service";

export const maxDuration = 60; // the mail server may need several tries

export const POST = route(
  async ({ input, request }) => {
    const user = await registerUser(input);
    await createSession(user._id, request.headers.get("user-agent"));
    after(() => sendVerification(user));
    return publicUser(user);
  },
  { auth: false, body: registerSchema, status: 201, rateLimit: { name: "register", limit: 10, windowSeconds: 3600 } },
);
