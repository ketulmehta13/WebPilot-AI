import { defineConfig, devices } from "@playwright/test";
import { WEB } from "./tests/e2e/env.mjs";

const everywhere = { testIgnore: /visual/ };
const flows = { testMatch: /flows|shell/ };

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  snapshotPathTemplate: "tests/e2e/snapshots/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.01, stylePath: "./tests/e2e/visual.css" } },
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  use: { baseURL: WEB, trace: "retain-on-failure", locale: "en-US", timezoneId: "UTC", contextOptions: { reducedMotion: "reduce" } },
  webServer: { command: "node tests/e2e/server.mjs", url: `${WEB}/api/health`, reuseExistingServer: !process.env.CI, timeout: 90_000 },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, ...everywhere },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } }, ...everywhere },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } }, ...everywhere },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }, ...flows },
    { name: "tablet", use: { ...devices["iPad Pro 11"], viewport: { width: 834, height: 1194 } }, ...flows },
    // Fonts are drawn differently on each system, so the pictures are compared on the machine that made them.
    ...(process.env.CI ? [] : [{ name: "visual", testMatch: /visual/, use: { ...devices["Desktop Chrome"] } }]),
  ],
});
