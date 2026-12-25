import { expect, test } from "./fixtures.mjs";

const LINKS = [["Overview", "/dashboard"], ["New task", "/dashboard/command"], ["Browsers", "/dashboard/browser"], ["History", "/dashboard/history"], ["Workflows", "/dashboard/workflows"], ["Analytics", "/dashboard/analytics"], ["Settings", "/dashboard/settings"]];
const isPhone = (page) => page.viewportSize().width < 768;

test("every sidebar link opens its page and is highlighted", async ({ page }) => {
  await page.goto("/dashboard/settings");
  for (const [name, path] of LINKS) {
    if (isPhone(page)) await page.getByRole("button", { name: "Open menu" }).click();
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(path);
    if (isPhone(page)) {
      await expect(page.getByRole("dialog")).toHaveCount(0); // the drawer closes on navigation
      await page.getByRole("button", { name: "Open menu" }).click();
    }
    await expect(nav.locator("[aria-current=page]")).toHaveText(name);
    if (isPhone(page)) await page.keyboard.press("Escape");
  }
});

test("phone: the drawer keeps focus, closes on Escape and gives focus back", async ({ page }) => {
  test.skip(!isPhone(page), "Only phones have a drawer");
  await page.goto("/dashboard/history");
  const menu = page.getByRole("button", { name: "Open menu" });
  await menu.click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await drawer.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test("theme switches, survives a reload and does not flash", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/dashboard/history");
  const root = page.locator("html");
  await expect(root).toHaveClass(/light/);
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Your account" }).click();
    await page.getByRole("menuitem", { name: "Use dark theme" }).click();
  } else await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(root).toHaveClass(/dark/);
  await page.addInitScript(() => {
    const look = () => (document.querySelector("header") ? (window.firstTheme = document.documentElement.className) : requestAnimationFrame(look));
    requestAnimationFrame(look);
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.firstTheme)).toMatch(/dark/);
  await expect(root).toHaveClass(/dark/);
});

test("account menu: settings and sign out", async ({ page, account }) => {
  await page.goto("/dashboard/history");
  const button = page.getByRole("button", { name: "Your account" });
  await button.click();
  await expect(page.getByRole("menu")).toContainText(account.email);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL("/dashboard/settings");
  await button.click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard/history");
  await expect(page).toHaveURL("/login");
});

test("a waiting approval is announced on other pages", async ({ page, account }) => {
  await page.goto("/dashboard/history");
  await expect(page.getByText("A task needs your approval.")).toBeVisible();
  await page.getByRole("link", { name: "Review" }).click();
  await expect(page).toHaveURL(`/dashboard/tasks/${account.waiting}`);
  await expect(page.getByText("A task needs your approval.")).toHaveCount(0);
});

test.describe("signed out", () => {
  test.use({ seed: null, allowed: ["404"] });
  test("unknown address shows the 404 page", async ({ page }) => {
    expect((await page.goto("/nowhere/at-all")).status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.getByRole("link", { name: "Go to the start page" }).click();
    await expect(page).toHaveURL("/");
  });
  test("protected pages ask to sign in", async ({ page }) => {
    for (const [, path] of LINKS) {
      await page.goto(path);
      await expect(page).toHaveURL("/login");
    }
  });
});
