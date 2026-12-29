import "server-only";
import nodemailer from "nodemailer";
import { logError } from "@/lib/log";
import { env } from "@/lib/env";
import { Notification, User } from "@/models";
import { recordEmail } from "./runner.service";

const MAX_ATTEMPTS = 6;
const CLAIM_MS = 120_000;
let transport;

export const emailEnabled = () => Boolean(env().SMTP_URL);

export async function sendEmail({ to, subject, text }) {
  const { SMTP_URL, EMAIL_FROM } = env();
  transport ??= nodemailer.createTransport(SMTP_URL, { connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 12_000 });
  try {
    await transport.sendMail({ from: EMAIL_FROM, to, subject, text });
  } catch (error) {
    if (error.code !== "EENVELOPE") await recordEmail(false); // EENVELOPE: only this address was refused
    throw error;
  }
  await recordEmail(true);
}

/** Stores an email about a scheduled task. A repeated call with the same key does nothing. */
export async function queueNotification(userId, key, { subject, text }) {
  await Notification.updateOne({ key }, { $setOnInsert: { user: userId, subject, text } }, { upsert: true });
}

/** Sends what is due. Runs after a callback and on every scheduler tick, so a mail server outage only delays things. */
export async function deliverNotifications(limit = 20) {
  if (!emailEnabled()) return;
  for (let i = 0; i < limit; i++) {
    const now = Date.now();
    const mail = await Notification.findOneAndUpdate(
      { sentAt: null, attempts: { $lt: MAX_ATTEMPTS }, nextTryAt: { $lte: new Date(now) } },
      { $inc: { attempts: 1 }, nextTryAt: new Date(now + CLAIM_MS) },
      { returnDocument: "after", sort: { nextTryAt: 1 } },
    ).lean();
    if (!mail) return;
    const user = await User.findById(mail.user).select("email emailVerifiedAt preferences").lean();
    // Checked now rather than when it was queued: the user may have switched notifications off since.
    const wanted = user?.emailVerifiedAt && user.preferences.emailNotifications;
    try {
      if (wanted) await sendEmail({ to: user.email, subject: mail.subject, text: mail.text });
      await Notification.updateOne({ _id: mail._id }, { sentAt: new Date() });
    } catch (error) {
      logError("[email]", error.code ?? error.message);
      await Notification.updateOne({ _id: mail._id }, { nextTryAt: new Date(Date.now() + 60_000 * 2 ** mail.attempts) });
      return; // the mail server has a problem, so do not try the rest now
    }
  }
}
