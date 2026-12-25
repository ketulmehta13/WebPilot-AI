import "server-only";
import { AppError, notFound } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/lib/password";
import { AuthToken, Session, User, UserMemory } from "@/models";
import { emailEnabled } from "./email.service";

const MAX_MEMORIES = 50;

export function publicUser(user) {
  const { allowedDomains = [], blockedDomains = [], approvalMode, provider, maxSteps, emailNotifications = true } = user.preferences ?? {};
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    emailEnabled: emailEnabled(),
    createdAt: user.createdAt,
    preferences: { allowedDomains, blockedDomains, approvalMode, provider, maxSteps, emailNotifications },
  };
}

export async function registerUser({ name, email, password }) {
  try {
    return await User.create({ name, email, passwordHash: await hashPassword(password) });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists.", {
        fields: { email: "An account with this email already exists." },
      });
    }
    throw error;
  }
}

let dummyHash;

export async function authenticate({ email, password }) {
  const user = await User.findOne({ email }).select("+passwordHash").lean();
  // Hash even for unknown emails so response time does not reveal which accounts exist.
  dummyHash ??= await hashPassword("no-such-account");
  const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
  if (!user || !ok) throw new AppError(401, "BAD_CREDENTIALS", "Email or password is incorrect.");
  return user;
}

export async function updateUser(userId, { name, preferences = {} }) {
  const set = Object.fromEntries(Object.entries(preferences).map(([k, v]) => [`preferences.${k}`, v]));
  if (name) set.name = name;
  return User.findByIdAndUpdate(userId, { $set: set }, { returnDocument: "after", runValidators: true }).lean();
}

export async function checkPassword(userId, password, field) {
  const user = await User.findById(userId).select("+passwordHash").lean();
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    const message = field === "currentPassword" ? "Current password is incorrect." : "Password is incorrect.";
    throw new AppError(400, "BAD_CREDENTIALS", message, { fields: { [field]: message } });
  }
}

/** Changes the password and signs out every session; the caller creates a fresh one. */
export async function changePassword(userId, { currentPassword, newPassword }) {
  await checkPassword(userId, currentPassword, "currentPassword");
  await User.updateOne({ _id: userId }, { passwordHash: await hashPassword(newPassword) });
  await Promise.all([Session.deleteMany({ user: userId }), AuthToken.deleteMany({ user: userId, purpose: "reset" })]);
}

const publicMemory = (m) => ({ id: String(m._id), content: m.content, createdAt: m.createdAt });

export async function listMemories(userId) {
  const memories = await UserMemory.find({ user: userId }).sort({ createdAt: -1 }).limit(MAX_MEMORIES).lean();
  return memories.map(publicMemory);
}

export async function addMemory(userId, { content }) {
  if ((await UserMemory.countDocuments({ user: userId })) >= MAX_MEMORIES) {
    throw new AppError(409, "LIMIT_REACHED", `You can keep up to ${MAX_MEMORIES} notes. Delete one first.`);
  }
  return publicMemory(await UserMemory.create({ user: userId, content }));
}

export async function deleteMemory(userId, id) {
  const { deletedCount } = await UserMemory.deleteOne({ _id: id, user: userId });
  if (!deletedCount) throw notFound("Note");
}
