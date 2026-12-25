// Fixed values for a throwaway server and database. Nothing here is used outside the tests.
export const WEB = "http://localhost:3200";
export const AGENT_PORT = 8020;
export const MONGO_PORT = 27218;
export const MONGODB_URI = `mongodb://127.0.0.1:${MONGO_PORT}/webpilot_tests`;
export const AUTH_SECRET = "only-for-tests-auth-0123456789-0123456789";
export const AGENT_SERVICE_SECRET = "only-for-tests-agent-0123456789-0123456789";
