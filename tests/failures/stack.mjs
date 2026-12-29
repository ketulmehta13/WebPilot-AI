// Starts the separate copy and keeps it running until Ctrl+C:  node tests/failures/stack.mjs
// Needs Docker, the engine image (docker compose build agent) and a build of the web app (npm run build).
// ENGINE_IMAGE tests another image. FREE_HOST=1 gives the first engine what a free host does: 512 MB, 1 CPU, its own Redis, one task at a time.
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AGENT_SERVICE_SECRET, AUTH_SECRET, MONGODB_URI, NAMES, PORTS, WEB } from "./env.mjs";
import { startMocks, state } from "./mock.mjs";

const run = promisify(execFile);
const docker = (...args) => run("docker", args);
const engineCode = fileURLToPath(new URL("../../python-agent/app", import.meta.url));

const FREE_HOST = Boolean(process.env.FREE_HOST);

async function startEngine(name, port, db, extra, limits = []) {
  const env = {
    AGENT_SERVICE_SECRET, WEB_APP_URL: `http://host.docker.internal:${PORTS.web}`, REDIS_URL: `redis://host.docker.internal:${PORTS.redis}/${db}`,
    DEFAULT_PROVIDER: "gemini", GEMINI_API_KEY: "not-a-real-key", GOOGLE_GEMINI_BASE_URL: `http://host.docker.internal:${PORTS.mock}`,
    ALLOW_PRIVATE_NETWORK: "true", ...extra, // the test websites are on this computer
  };
  await docker("run", "-d", "--init", ...limits, "--name", name, "-p", `127.0.0.1:${port}:8000`, "-v", `${engineCode}:/srv/app:ro`,
    ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), process.env.ENGINE_IMAGE ?? "webpilotai-agent:latest");
}

let web;
function startWeb() {
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  web = spawn(process.execPath, ["--import", new URL("./redirect-gemini.mjs", import.meta.url).href, next, "start", "-p", String(PORTS.web)], {
    stdio: "inherit",
    // Every variable of the app is set here, so nothing is taken from .env.local.
    env: {
      ...process.env, NODE_ENV: "production", MONGODB_URI, AUTH_SECRET, AGENT_SERVICE_SECRET, AGENT_SERVICE_URL: `http://127.0.0.1:${PORTS.tunnel}`, NEXT_PUBLIC_APP_URL: WEB,
      SMTP_URL: `smtp://127.0.0.1:${PORTS.smtp}`, EMAIL_FROM: "WebPilot <no-reply@localhost>", GEMINI_API_KEY: "not-a-real-key", GEMINI_MODEL: "gemini-3.5-flash-lite",
      REALTIME_API_KEY: "", REALTIME_API_SECRET: "", MAX_ACTIVE_TASKS_PER_USER: "3", DEMO_MODE: "off",
    },
  });
}

const removeContainers = () => docker("rm", "-f", "-v", ...Object.values(NAMES)).catch(() => {});

async function stop() {
  web?.kill();
  await removeContainers();
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

await removeContainers();
startMocks();
await Promise.all([
  docker("run", "-d", "--name", NAMES.mongo, "-p", `127.0.0.1:${PORTS.mongo}:27017`, "mongo:8"),
  docker("run", "-d", "--name", NAMES.redis, "-p", `127.0.0.1:${PORTS.redis}:6379`, "redis:8-alpine", "redis-server", "--appendonly", "yes"),
]);
await run(process.execPath, ["scripts/sync-indexes.mjs"], { env: { ...process.env, MONGODB_URI } });
startWeb();
await Promise.all([
  startEngine(NAMES.engineA, PORTS.engineA, 0, FREE_HOST ? { MAX_CONCURRENT_TASKS: "1", REDIS_URL: "" } : { MAX_CONCURRENT_TASKS: "2" }, FREE_HOST ? ["--memory", "512m", "--memory-swap", "512m", "--cpus", "1"] : []),
  startEngine(NAMES.engineB, PORTS.engineB, 1, { MAX_CONCURRENT_TASKS: "4", TASK_TIMEOUT_SECONDS: "30" }), // short time limit
]);

// Lets the tests switch things off and on, and read what the mocks saw.
createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://x");
  if (pathname === "/set") for (const [key, value] of searchParams) state[key] = value;
  if (pathname === "/web/stop") web.kill();
  if (pathname === "/web/start") startWeb();
  if (pathname === "/stop") { response.end("{}"); return stop(); }
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ calls: state.calls, mails: state.mails, tunnel: state.tunnel, smtp: state.smtp }));
}).listen(PORTS.control, "127.0.0.1", () => console.log("READY"));
