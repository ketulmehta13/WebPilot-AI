// A separate copy of the whole product for failure tests: own database, queue, engine, ports and secrets.
// Nothing here can reach the live site, its database or a paid service.
export const PORTS = { web: 3300, mongo: 27317, redis: 6479, tunnel: 8197, mock: 8199, smtp: 8198, control: 8196, engineA: 8101, engineB: 8102 };
export const WEB = `http://localhost:${PORTS.web}`;
export const CONTROL = `http://127.0.0.1:${PORTS.control}`;
export const MONGODB_URI = `mongodb://127.0.0.1:${PORTS.mongo}/webpilot_failures?directConnection=true`;
export const SITE = `http://host.docker.internal:${PORTS.mock}`; // the test websites, as the engine's browser sees them
export const AUTH_SECRET = "only-for-tests-auth-0123456789-0123456789";
export const AGENT_SERVICE_SECRET = "only-for-tests-agent-0123456789-0123456789";
export const NAMES = { mongo: "wp-fail-mongo", redis: "wp-fail-redis", engineA: "wp-fail-engine-a", engineB: "wp-fail-engine-b" };
