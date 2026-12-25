// The main journey on every device: sign in, start a task, find it in the history, change a setting.
import { expect, test } from "./fixtures.mjs";
import { PASSWORD, seedUser } from "./seed.mjs";

test.use({ seed: null });

test("sign in, run a task, find it, change a setting", async ({ page }) => {
  const { email } = await seedUser("empty");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");

  await page.goto("/dashboard/command");
  await page.getByLabel("What should be done?").fill("List the bikes with prices");
  await page.getByRole("button", { name: "Start task" }).click();
  await expect(page).toHaveURL(/\/dashboard\/tasks\//);
  await expect(page.getByRole("region", { name: "Report" })).toContainText("two bikes", { timeout: 30_000 });
  await expect(page.getByText("Task completed")).toBeVisible();

  await page.goto("/dashboard/history");
  const row = page.getByRole("link", { name: /List the bikes with prices/ });
  await expect(row).toContainText("Completed");
  await row.click();
  await expect(page.getByRole("heading", { level: 1, name: "List the bikes with prices" })).toBeVisible();

  await page.goto("/dashboard/settings");
  await page.getByLabel("Step limit per task").fill("25");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Step limit per task")).toHaveValue("25");
});
