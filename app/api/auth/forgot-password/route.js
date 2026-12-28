import { after } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { forgotPasswordSchema } from "@/lib/validations/auth";
import { requireEmail, sendPasswordReset } from "@/services/account.service";

export const maxDuration = 60; // the mail server may need several tries

export const POST = route(
  async ({ input }) => {
    await requireEmail();
    // Applies whether or not the account exists. The email is sent afterwards, so neither answer nor timing reveals it.
    await enforceRateLimit("forgot-email", input.email, { limit: 3, windowSeconds: 3600 });
    after(() => sendPasswordReset(input.email));
  },
  { auth: false, body: forgotPasswordSchema, rateLimit: { name: "forgot", limit: 10, windowSeconds: 3600 } },
);
