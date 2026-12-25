import { after } from "next/server";
import { route } from "@/lib/route";
import { requireEmail, sendVerification } from "@/services/account.service";

export const POST = route(
  ({ user }) => {
    requireEmail();
    after(() => sendVerification(user));
  },
  { rateLimit: { name: "send-verification", limit: 3, windowSeconds: 3600 } },
);
