import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, inject, vi } from "vitest";
import * as models from "@/models";
import { connectDb } from "@/lib/mongodb";
import { settled } from "./helpers";

process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.AUTH_SECRET = "test-auth-secret-0123456789-0123456789";
process.env.AGENT_SERVICE_URL = "http://agent.test";
process.env.AGENT_SERVICE_SECRET = "test-agent-secret-0123456789-0123456789";
process.env.MONGODB_URI = `${inject("mongoUri")}wp-${randomUUID().slice(0, 8)}`;

process.env.SMTP_URL = "smtp://mail.test:25";
process.env.DEMO_MODE = "off"; // demo.test.js switches it on

// Work handed to after() is collected; tests wait for it with settled().
globalThis.afterWork = [];
vi.mock("next/server", async (original) => ({ ...(await original()), after: (work) => globalThis.afterWork.push(Promise.resolve().then(work)) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: (mail) => globalThis.sendMail(mail) }) } }));

const jar = new Map();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name, value) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
}));
globalThis.cookieJar = jar;

beforeAll(async () => {
  await connectDb();
  await Promise.all(Object.values(models).map((m) => m.init()));
});
beforeEach(async () => {
  jar.clear();
  globalThis.outbox = [];
  globalThis.sendMail = async (mail) => globalThis.outbox.push(mail);
  await Promise.all(Object.values(models).map((m) => m.deleteMany({})));
});
afterEach(() => settled()); // nothing may leak into the next test
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
