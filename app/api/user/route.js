import { route } from "@/lib/route";
import { deleteAccountSchema, updateUserSchema } from "@/lib/validations/user";
import { deleteAccount } from "@/services/privacy.service";
import { publicUser, updateUser } from "@/services/user.service";

export const GET = route(({ user }) => publicUser(user));

export const PATCH = route(async ({ userId, input }) => publicUser(await updateUser(userId, input)), {
  body: updateUserSchema,
});

export const DELETE = route(({ user, input }) => deleteAccount(user, input.password), {
  body: deleteAccountSchema, rateLimit: { name: "password", limit: 5, windowSeconds: 900 },
});
