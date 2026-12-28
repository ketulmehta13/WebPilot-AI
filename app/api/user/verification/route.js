import { after } from "next/server";
import { route } from "@/lib/route";
import { requireEmail, sendVerification } from "@/services/account.service";

export const maxDuration = 60; // the mail server may need several tries

export const POST = route(
  async ({ user }) => {
    await requireEmail();
    after(() => sendVerification(user));
  },
  { rateLimit: { name: "send-verification", limit: 3, windowSeconds: 3600 } },
);
