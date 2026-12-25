import { route } from "@/lib/route";
import { updateUserSchema } from "@/lib/validations/user";
import { publicUser, updateUser } from "@/services/user.service";

export const GET = route(({ user }) => publicUser(user));

export const PATCH = route(async ({ userId, input }) => publicUser(await updateUser(userId, input)), {
  body: updateUserSchema,
});
