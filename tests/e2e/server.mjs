// Starts everything the browser tests need: a temporary database, the mock engine and the built app.
import { execFile, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AGENT_PORT, AGENT_SERVICE_SECRET, AUTH_SECRET, MONGO_PORT, MONGODB_URI, WEB } from "./env.mjs";
import { startMockAgent } from "./mock-agent.mjs";

const mongo = await MongoMemoryServer.create({ instance: { port: MONGO_PORT, launchTimeout: 60_000 } });
await promisify(execFile)(process.execPath, ["scripts/sync-indexes.mjs"], { env: { ...process.env, MONGODB_URI } }); // as in production: the app itself creates no indexes
startMockAgent();
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const app = spawn(process.execPath, [next, "start", "-p", new URL(WEB).port], {
  stdio: "inherit",
  env: {
    ...process.env, MONGODB_URI, AUTH_SECRET, AGENT_SERVICE_SECRET, AGENT_SERVICE_URL: `http://127.0.0.1:${AGENT_PORT}`,
    NEXT_PUBLIC_APP_URL: WEB, SMTP_URL: "smtp://127.0.0.1:1", REALTIME_API_KEY: "", REALTIME_API_SECRET: "", MAX_ACTIVE_TASKS_PER_USER: "10",
  },
});
async function stop() {
  app.kill();
  await mongo.stop();
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
app.on("exit", stop);
