import "server-only";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { logError } from "@/lib/log";
import { hashToken } from "@/lib/auth";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { AuthToken, Session, User } from "@/models";
import { emailEnabled, sendEmail } from "./email.service";
import { getRunner } from "./runner.service";

const EMAIL_TROUBLE_MS = 5 * 60_000;
/** Pauses before trying a link again. The link itself is a secret, so it is not stored for later like other emails. */
export const LINK_RETRIES = [3_000, 12_000];

const LINKS = {
  reset: {
    path: "/reset-password", minutes: 60, subject: "Reset your WebPilot password",
    text: (link) => `Someone asked to reset the password of your WebPilot account. To choose a new one, open this link within an hour:\n\n${link}\n\nIf this was not you, ignore this email. Your password stays the same.`,
  },
  verify: {
    path: "/verify-email", minutes: 24 * 60, subject: "Confirm your email address for WebPilot",
    text: (link) => `To confirm that this address belongs to your WebPilot account, open this link within 24 hours:\n\n${link}\n\nIf you did not create an account, ignore this email.`,
  },
};

/** Sends a single-use link. Never throws: callers run it after the response, and must not reveal the outcome. */
async function sendLink(user, purpose) {
  const { path, minutes, subject, text } = LINKS[purpose];
  const token = randomBytes(32).toString("base64url");
  try {
    await AuthToken.deleteMany({ user: user._id, purpose }); // only the newest link works
    await AuthToken.create({
      user: user._id, purpose, email: user.email, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + minutes * 60_000),
    });
    // After "#", so the token never reaches server logs or other sites.
    const mail = { to: user.email, subject, text: text(new URL(`${path}#${token}`, env().NEXT_PUBLIC_APP_URL).href) };
    for (let attempt = 0; ; attempt++) {
      try {
        return await sendEmail(mail);
      } catch (error) {
        if (attempt === LINK_RETRIES.length || error.code === "EENVELOPE") throw error;
        await wait(LINK_RETRIES[attempt]);
      }
    }
  } catch (error) {
    logError("[email]", purpose, error.code ?? error.message);
  }
}

/** Says so up front when emails cannot be sent. This does not depend on the address, so it reveals nothing about accounts. */
export async function requireEmail() {
  if (!emailEnabled()) throw new AppError(503, "EMAIL_DISABLED", "Sending email is not set up on this server.");
  const { emailFailedAt } = await getRunner();
  if (emailFailedAt && Date.now() - emailFailedAt < EMAIL_TROUBLE_MS) {
    throw new AppError(503, "EMAIL_UNAVAILABLE", "We cannot send emails right now. Try again in a few minutes.");
  }
}

export async function sendVerification(user) {
  if (emailEnabled() && !user.emailVerifiedAt) await sendLink(user, "verify");
}

export async function sendPasswordReset(email) {
  const user = await User.findOne({ email }).lean();
  if (user) await sendLink(user, "reset");
}

async function redeem(token, purpose) {
  const found = await AuthToken.findOneAndDelete({ tokenHash: hashToken(token), purpose, expiresAt: { $gt: new Date() } }).lean();
  if (!found) throw new AppError(400, "BAD_LINK", "This link has expired or was already used. Ask for a new one.");
  return found;
}

/** Sets the new password and signs out every device. Opening the link also proves that the address is the user's. */
export async function resetPassword({ token, password }) {
  const { user, email } = await redeem(token, "reset");
  const passwordHash = await hashPassword(password);
  await User.updateOne({ _id: user, email }, { passwordHash, emailVerifiedAt: new Date() });
  await Promise.all([Session.deleteMany({ user }), AuthToken.deleteMany({ user })]);
}

export async function verifyEmail({ token }) {
  const { user, email } = await redeem(token, "verify");
  await User.updateOne({ _id: user, email }, { emailVerifiedAt: new Date() });
}
