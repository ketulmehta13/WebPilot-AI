import { z } from "zod";
import { APPROVAL_MODES, PROVIDERS } from "../constants";
import { domainList } from "./common";

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name").max(80),
    preferences: z
      .object({
        allowedDomains: domainList,
        blockedDomains: domainList,
        approvalMode: z.enum(APPROVAL_MODES),
        provider: z.enum(PROVIDERS),
        emailNotifications: z.boolean(),
        maxSteps: z.coerce.number().int().min(5).max(60),
      })
      .partial(),
  })
  .partial();

export const deleteAccountSchema = z.object({ password: z.string().min(1, "Enter your password").max(200) });

export const memorySchema = z.object({ content: z.string().trim().min(3, "Write at least 3 characters").max(500) });
