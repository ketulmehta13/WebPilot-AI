import { expect, open, test } from "./fixtures.mjs";
import { TOTALS } from "./seed.mjs";

const rows = (page) => page.locator("main li a[href*='/dashboard/tasks/']");

test.describe("overview", () => {
  test("numbers match the data", async ({ page }) => {
    await open(page, "overview");
    const stats = page.getByLabel("Last 30 days").locator("> div");
    await expect(stats.nth(0)).toContainText(`${TOTALS.tasks}${TOTALS.completed} completed`);
    await expect(stats.nth(1)).toContainText(TOTALS.success);
    await expect(stats.nth(2)).toContainText(TOTALS.avg);
    await expect(stats.nth(3)).toContainText(TOTALS.tokens);
  });
  test("lists the latest finished tasks and links to the history", async ({ page }) => {
    await open(page, "overview");
    const recent = page.locator("section", { has: page.getByRole("heading", { name: "Recently finished" }) });
    await expect(recent.getByRole("listitem")).toHaveCount(8);
    for (const [i, [title, status]] of [["Compare bike prices 1", "Completed"], ["Collect museum hours 2", "Failed"], ["Look up train times 3", "Cancelled"]].entries()) {
      await expect(recent.getByRole("listitem").nth(i)).toContainText(title);
      await expect(recent.getByRole("listitem").nth(i)).toContainText(status);
    }
    await page.getByRole("link", { name: "See all" }).click();
    await expect(page).toHaveURL("/dashboard/history");
  });
  test("shows what waits and what runs, and has no composer", async ({ page, account }) => {
    await open(page, "overview");
    const waiting = page.getByRole("region", { name: "Needs your approval" });
    await expect(waiting.getByRole("listitem")).toHaveCount(1);
    const running = page.getByRole("region", { name: "Running now" });
    await expect(running.locator(".dot-running")).toBeVisible();
    await expect(running).toContainText("Reading the page");
    await expect(page.locator(".composer, textarea")).toHaveCount(0);
    await expect(page.getByText("A task needs your approval.")).toHaveCount(0);
    await waiting.getByRole("link", { name: /Review/ }).click();
    await expect(page).toHaveURL(`/dashboard/tasks/${account.waiting}`);
  });
  test("New task opens the composer, ready to type", async ({ page }) => {
    await open(page, "overview");
    await page.getByRole("main").getByRole("link", { name: "New task" }).click();
    await expect(page).toHaveURL("/dashboard/command");
    await expect(page.getByLabel("What should be done?")).toBeFocused();
  });
  test.describe("new user", () => {
    test.use({ seed: "empty" });
    test("shows what will be listed", async ({ page }) => {
      await open(page, "overview-empty");
      await expect(page.getByText("No tasks yet")).toBeVisible();
      await expect(page.getByRole("main").getByRole("region")).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("link", { name: "New task" })).toHaveCount(1);
    });
  });
});

test.describe("new task", () => {
  test("nothing is sent without a description or with invalid options", async ({ page }) => {
    await open(page, "new-task");
    const start = page.getByRole("button", { name: "Start task" });
    await start.click();
    const box = page.getByLabel("What should be done?");
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").first()).toBeVisible();

    await box.fill("Collect the opening hours");
    const options = page.getByRole("button", { name: "Options" });
    await expect(page.getByLabel(/Start page/)).toHaveCount(0);
    await options.click();
    await expect(options).toHaveAttribute("aria-expanded", "true");
    await page.getByLabel(/Start page/).fill("not a url");
    await page.getByLabel(/Only visit these sites/).fill("no spaces allowed");
    await start.click();
    await expect(page.getByLabel(/Start page/)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel(/Only visit these sites/)).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL("/dashboard/command");
    await page.getByLabel(/Start page/).fill("");
    await page.getByLabel(/Only visit these sites/).fill("");
    await options.click();
    await expect(page.getByLabel(/Start page/)).toHaveCount(0);
  });
  test("examples fill the form", async ({ page }) => {
    await open(page, "new-task");
    await page.getByRole("button", { name: "Collect top stories" }).click();
    await expect(page.getByLabel("What should be done?")).toHaveValue(/Hacker News/);
    await expect(page.getByLabel(/Start page/)).toHaveValue("https://news.ycombinator.com");
    await page.getByRole("button", { name: "Compare plans" }).click();
    await expect(page.getByLabel("What should be done?")).toHaveValue(/Vercel/);
    await expect(page.getByLabel(/Start page/)).toHaveCount(0);
  });
});

test.describe("history", () => {
  test("search, status filter, colours and pages", async ({ page }) => {
    await open(page, "history");
    await expect(rows(page)).toHaveCount(20);
    await page.getByRole("button", { name: "Older" }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await expect(rows(page)).toHaveCount(6);

    const filter = page.getByLabel("Filter by status");
    for (const [option, label, tone, count] of [["Completed", "Completed", "good", 18], ["Failed", "Failed", "bad", 4], ["Cancelled", "Cancelled", "neutral", 2]]) {
      await filter.click();
      await page.getByRole("option", { name: option }).click();
      await expect(rows(page)).toHaveCount(count);
      await expect(page.locator(`main [data-slot=badge][data-tone=${tone}]`, { hasText: label })).toHaveCount(count);
    }
    await filter.click();
    await page.getByRole("option", { name: "In progress" }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(page.locator("[data-tone=active]")).toHaveText("Running");
    await expect(page.locator("main li [data-tone=warning]")).toHaveText("Needs approval");

    await page.getByLabel("Search tasks").fill("nothing like this");
    await expect(page.getByText("No matching tasks")).toBeVisible();
    await filter.click();
    await page.getByRole("option", { name: "All statuses" }).click();
    await page.getByLabel("Search tasks").fill("museum hours 2");
    await expect(rows(page)).toHaveCount(1);
    await rows(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "The site did not answer." })).toBeVisible();
  });
});

test("browsers lists sessions and opens the task", async ({ page, account }) => {
  await open(page, "browsers");
  await expect(rows(page)).toHaveCount(5);
  await rows(page).filter({ hasText: "Alpha bike" }).click();
  await expect(page).toHaveURL(`/dashboard/tasks/${account.running}`);
});

test.describe("task", () => {
  test("shows report, data, steps and the browser", async ({ page, account }) => {
    await open(page, "task-done", account);
    await expect(page.getByRole("region", { name: "Report" })).toContainText("two bikes");
    await expect(page.getByRole("cell", { name: "499 EUR" })).toBeVisible();
    await expect(page.getByRole("log")).toContainText("Opened the list of bikes");
    await expect(page.getByRole("img", { name: /Browser showing All bikes/ })).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  });
  test("updates live while it runs, and can be cancelled", async ({ page, account }) => {
    await open(page, "task-running", account);
    await expect(page.locator(".dot-running")).toBeVisible();
    await page.getByRole("button", { name: "Cancel task" }).click();
    await expect(page.getByRole("region", { name: "Progress" })).toContainText("Cancelled");
  });
  for (const [button, outcome] of [["Approve", "Placed the order"], ["Reject", "Skipped the order"]]) {
    test(`approval: ${button}`, async ({ page }) => {
      await open(page, "new-task");
      await page.getByLabel("What should be done?").fill(`Buy a bike with approval, then ${button}`);
      await page.getByRole("button", { name: "Start task" }).click();
      const card = page.getByRole("region", { name: "Approval needed" });
      await expect(card).toContainText("Place the order", { timeout: 30_000 });
      await card.getByRole("button", { name: button }).click();
      await expect(page.getByRole("log")).toContainText(outcome, { timeout: 30_000 });
      await expect(page.getByRole("region", { name: "Progress" })).toContainText("Completed");
      await expect(card).toHaveCount(0);
    });
  }
  test("run again starts a new task and shows what changed", async ({ page, account }) => {
    await open(page, "task-done", account);
    await page.getByRole("button", { name: "Run again" }).click();
    await expect(page).not.toHaveURL(new RegExp(account.done));
    await expect(page.getByRole("region", { name: "Report" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Changes" })).toContainText("Since the last run");
  });
  test("deleting asks first", async ({ page, account }) => {
    await open(page, "task-done", account);
    page.once("dialog", (d) => d.dismiss());
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("region", { name: "Report" })).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page).toHaveURL("/dashboard/history");
    await expect(page.getByText("Compare bike prices 1", { exact: true })).toHaveCount(0);
  });
});
