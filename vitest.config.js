import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "server-only": `${root}tests/stubs/empty.js`, "@": root.replace(/[\\/]$/, "") } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "server", include: ["tests/unit/**/*.test.js"], globalSetup: "./tests/global-setup.js", setupFiles: "./tests/setup.js", hookTimeout: 60_000, testTimeout: 30_000 },
      },
      { extends: true, test: { name: "ui", include: ["tests/unit/**/*.test.jsx"], environment: "jsdom" } },
    ],
  },
});
