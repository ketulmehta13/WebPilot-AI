// Workflows, analytics and settings.
import { expect, open, test } from "./fixtures.mjs";
import { TOTALS } from "./seed.mjs";

test.describe("workflows", () => {
  test.describe("create, edit, run, delete", () => {
    test.use({ seed: "empty", allowed: ["400"] });
    test("whole life of a workflow", async ({ page }) => {
      await open(page, "workflows-empty");
      await expect(page.getByText("No workflows yet")).toBeVisible();
      await page.getByRole("button", { name: "New workflow" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Save workflow" }).click();
      await expect(dialog.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
      await expect(dialog.getByLabel("Task", { exact: true })).toHaveAttribute("aria-invalid", "true");
      await dialog.getByLabel("Name").fill("Price watch");
      await dialog.getByLabel("Task", { exact: true }).fill("List the price of every {{product_type}}");
      await dialog.getByRole("button", { name: "Save workflow" }).click();
      const card = page.locator("main li", { has: page.getByRole("heading", { name: "Price watch" }) });
      await expect(card).toContainText("Not run yet");

      await page.getByRole("button", { name: "Edit Price watch" }).click();
      await dialog.getByLabel(/Description/).fill("Runs before shopping");
      await dialog.getByRole("button", { name: "Save workflow" }).click();
      await expect(card).toContainText("Runs before shopping");

      await card.getByRole("button", { name: "Run", exact: true }).click();
      await dialog.getByRole("button", { name: "Run workflow" }).click();
      await expect(dialog.getByText('Fill in "Product type".')).toBeVisible();
      await dialog.getByLabel("Product type").fill("bike");
      await dialog.getByRole("button", { name: "Run workflow" }).click();
      await expect(page).toHaveURL(/\/dashboard\/tasks\//);

      await page.goto("/dashboard/workflows");
      await expect(card).toContainText("Run 1 time");
      page.once("dialog", (d) => d.dismiss());
      await page.getByRole("button", { name: "Delete Price watch" }).click();
      await expect(card).toBeVisible();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete Price watch" }).click();
      await expect(page.getByText("No workflows yet")).toBeVisible();
    });
  });
  test("a schedule can be set and removed", async ({ page }) => {
    await open(page, "workflows");
    await page.getByRole("button", { name: "Schedule Price check" }).click();
    await page.getByLabel("Product").fill("Alpha");
    await page.getByLabel("Time", { exact: true }).fill("07:30");
    await page.getByRole("button", { name: "Save schedule" }).click();
    await expect(page.getByText("Monday to Friday at 07:30")).toBeVisible();
    await page.getByRole("button", { name: "Schedule Price check" }).click();
    await page.getByRole("button", { name: "Remove schedule" }).click();
    await expect(page.getByText("Monday to Friday at 07:30")).toHaveCount(0);
  });
});

test.describe("analytics", () => {
  test("numbers, table and period", async ({ page }) => {
    await open(page, "analytics");
    const month = page.getByLabel("Last 30 days", { exact: true });
    await expect(month).toContainText(`${TOTALS.tasks}${TOTALS.completed} completed`);
    await expect(month).toContainText(TOTALS.success);

    const chart = page.getByRole("region", { name: "Finished tasks per day" });
    await expect(chart.locator(".recharts-bar-rectangle path").first()).toBeVisible();
    await chart.getByRole("button", { name: "Show as table" }).click();
    const sum = async (column) => (await chart.locator(`tbody td:nth-child(${column})`).allTextContents()).reduce((n, v) => n + Number(v.replaceAll(",", "")), 0);
    expect(await sum(2)).toBe(TOTALS.completed);
    expect(await sum(3)).toBe(TOTALS.failed + TOTALS.cancelled);

    const tokens = page.getByRole("region", { name: "Tokens per day" });
    await tokens.getByRole("button", { name: "Show as table" }).click();
    expect((await tokens.locator("tbody td:nth-child(2)").allTextContents()).reduce((n, v) => n + Number(v.replaceAll(",", "")), 0)).toBe(TOTALS.tokensExact);

    await page.getByLabel("Period").click();
    await page.getByRole("option", { name: "Last 7 days" }).click();
    await expect(page.getByLabel("Last 7 days", { exact: true })).toContainText("84 completed");
  });
  test("charts follow the theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await open(page, "analytics");
    const bar = page.locator(".recharts-bar-rectangle path").first();
    const colour = () => bar.evaluate((e) => getComputedStyle(e).fill);
    await expect(bar).toBeVisible();
    const light = await colour();
    await page.getByRole("button", { name: "Switch between light and dark" }).click();
    await expect.poll(colour).not.toBe(light);
  });
});

test.describe("settings", () => {
  test("every field is saved and still there after a reload", async ({ page }) => {
    await open(page, "settings");
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);
    await page.getByLabel("Name", { exact: true }).fill("Ada Pilot");
    await page.getByLabel("Only allow these sites").fill("example.com, docs.example.com");
    await page.getByLabel("Never visit these sites").fill("bad.com");
    await page.getByLabel("Step limit per task").fill("12");
    await page.getByLabel("Ask for approval").click();
    await page.getByRole("option", { name: "Before every click and form entry" }).click();
    await page.getByLabel("Provider", { exact: true }).click();
    await expect(page.getByRole("option")).toHaveText(["Default of the engine", "Anthropic Claude", "Google Gemini", "OpenAI"]);
    await page.getByRole("option", { name: "Google Gemini" }).click();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ada Pilot");
    await expect(page.getByLabel("Only allow these sites")).toHaveValue("example.com, docs.example.com");
    await expect(page.getByLabel("Never visit these sites")).toHaveValue("bad.com");
    await expect(page.getByLabel("Step limit per task")).toHaveValue("12");
    await expect(page.getByLabel("Ask for approval")).toHaveText("Before every click and form entry");
    await expect(page.getByLabel("Provider", { exact: true })).toHaveText("Google Gemini");
  });
  test("wrong values are explained and Discard restores", async ({ page }) => {
    await open(page, "settings");
    const save = page.getByRole("button", { name: "Save settings" });
    const steps = page.getByLabel("Step limit per task");
    for (const [value, message] of [["4", "At least 5"], ["61", "At most 60"], ["7.5", "Enter a whole number"]]) {
      await steps.fill(value);
      await save.click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    await page.getByLabel("Name", { exact: true }).fill("");
    await page.getByLabel("Never visit these sites").fill("no good");
    await save.click();
    await expect(page.getByText("Enter your name", { exact: true })).toBeVisible();
    await expect(page.getByText("Enter a domain such as example.com")).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(steps).toHaveValue("30");
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Test Pilot");
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);
  });
  test("notes and password", async ({ page }) => {
    await open(page, "settings");
    await page.getByLabel("New note").fill("Show prices in rupees");
    await page.getByRole("button", { name: "Add note" }).click();
    await page.getByRole("button", { name: "Delete note: Show prices in rupees" }).click();
    await expect(page.getByText("Show prices in rupees", { exact: true })).toHaveCount(0);
    await page.getByLabel("Current password").fill("correct-horse-1");
    await page.getByLabel("New password").fill("another-horse-2");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed.")).toBeVisible();
  });
});
