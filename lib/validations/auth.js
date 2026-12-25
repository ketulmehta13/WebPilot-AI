import { z } from "zod";

const email = z.email("Enter a valid email address").max(254).transform((v) => v.toLowerCase());
const newPassword = z.string().min(10, "Use at least 10 characters").max(200, "Use at most 200 characters");

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email,
  password: newPassword,
});

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(200) });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(200),
  newPassword,
});
