import "server-only";
import { z } from "zod";

// Parsed lazily so `next build` works without runtime secrets.
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "must be a mongodb:// or mongodb+srv:// URI"),
  AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  AGENT_SERVICE_URL: z.url(),
  AGENT_SERVICE_SECRET: z.string().min(32, "must be at least 32 characters"),
  REALTIME_API_KEY: z.string().optional(),
  REALTIME_API_SECRET: z.string().optional(),
  SMTP_URL: z.string().regex(/^smtps?:\/\//, "must start with smtp:// or smtps://").optional(),
  EMAIL_FROM: z.string().default("WebPilot <no-reply@localhost>"),
  GEMINI_API_KEY: z.string().optional(), // switches Quick mode on
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  MAX_ACTIVE_TASKS_PER_USER: z.coerce.number().int().positive().default(3),
});

let cached;

export function env() {
  if (cached) return cached;
  // Treat `KEY=` in an env file as "not set".
  const source = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${detail}`);
  }
  cached = parsed.data;
  return cached;
}
