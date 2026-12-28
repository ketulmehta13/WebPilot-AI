// Loaded before the web app: Quick mode calls Google by a fixed address, and in these tests the call must go to the mock.
import { PORTS } from "./env.mjs";

const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : (input.url ?? String(input));
  return url.startsWith("https://generativelanguage.googleapis.com/") ? real(url.replace("https://generativelanguage.googleapis.com", `http://127.0.0.1:${PORTS.mock}`), init) : real(input, init);
};
