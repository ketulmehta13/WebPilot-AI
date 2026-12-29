import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { Session, User } from "@/models";
import { env } from "./env";
import { notFound } from "./errors";
import { connectDb, soon } from "./mongodb";

const SESSION_DAYS = 14;
const isProd = process.env.NODE_ENV === "production";
// `__Host-` pins the cookie to this exact host over HTTPS. Plain-HTTP localhost can't use it.
export const secureCookies = isProd && !process.env.NEXT_PUBLIC_APP_URL?.startsWith("http://localhost");
const SESSION_COOKIE = secureCookies ? "__Host-wp_session" : "wp_session";

export const hashToken = (token) => createHmac("sha256", env().AUTH_SECRET).update(token).digest("hex");

export async function createSession(userId, userAgent) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await Session.create({ user: userId, tokenHash: hashToken(token), userAgent: userAgent?.slice(0, 300), expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookies,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Returns the signed-in user, or null. */
export const getCurrentUser = () => soon(findCurrentUser());

async function findCurrentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await connectDb();
  const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } }).lean();
  return session ? User.findById(session.user).lean() : null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  jar.set(SESSION_COOKIE, "", { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/", maxAge: 0 });
}

async function currentHash() {
  return hashToken((await cookies()).get(SESSION_COOKIE)?.value ?? "");
}

export async function listSessions(userId) {
  const current = await currentHash();
  const sessions = await Session.find({ user: userId, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(50).lean();
  return sessions.map((s) => ({ id: String(s._id), userAgent: s.userAgent ?? "", signedInAt: s.createdAt, current: s.tokenHash === current }));
}

export async function signOutSession(userId, id) {
  const { deletedCount } = await Session.deleteOne({ _id: id, user: userId });
  if (!deletedCount) throw notFound("Session");
}

export async function signOutOthers(userId) {
  await Session.deleteMany({ user: userId, tokenHash: { $ne: await currentHash() } });
}
