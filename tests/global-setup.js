import { MongoMemoryServer } from "mongodb-memory-server";

// A real mongod process; each test file uses its own database on it.
export default async function setup({ provide }) {
  const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  provide("mongoUri", server.getUri());
  return () => server.stop();
}
