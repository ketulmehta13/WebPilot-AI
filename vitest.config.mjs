import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: { alias: { "server-only": `${root}tests/stubs/empty.js`, "@": root.replace(/[\\/]$/, "") } },
  test: {
    include: ["tests/**/*.test.js"],
    globalSetup: "./tests/global-setup.js",
    setupFiles: "./tests/setup.js",
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
});
