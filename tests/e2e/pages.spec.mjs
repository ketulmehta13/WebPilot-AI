// Rules every page must keep, at every size and in both themes.
import AxeBuilder from "@axe-core/playwright";
import { expect, open, PAGES, test } from "./fixtures.mjs";

const SIZES = [[360, 800], [390, 844], [414, 896], [768, 1024], [834, 1194], [844, 390], [1024, 768], [1280, 800], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440]];
const STARTERS = ["New task", "Start task", "Run task", "Start your first task", "Run again", "Run"];

/** Problems that can be read from the page itself. */
const inspect = () => {
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const all = (selector, root = document) => [...root.querySelectorAll(selector)].filter(seen);
  const found = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) {
    const wide = all("body *").filter((e) => e.getBoundingClientRect().right > root.clientWidth + 1).slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`);
    found.push(`scrolls sideways: ${root.scrollWidth} > ${root.clientWidth} ${wide}`);
  }
  if (all("h1").length !== 1) found.push(`${all("h1").length} h1`);
  if (all("main").length !== 1) found.push(`${all("main").length} main`);
  const signedIn = location.pathname.startsWith("/dashboard");
  const navs = all("nav[aria-label=Main]").length;
  if (signedIn && navs !== (innerWidth < 768 ? 0 : 1)) found.push(`${navs} main navigations`);
  if (signedIn && all("[aria-label='Open menu']").length !== (innerWidth < 768 ? 1 : 0)) found.push("menu button on the wrong size");
  const repeated = (list) => list.filter((v, i) => list.indexOf(v) !== i);
  const headings = repeated(all("h1,h2,h3").map((h) => h.textContent.trim()));
  if (headings.length) found.push(`repeated headings: ${headings}`);
  const ids = repeated([...document.querySelectorAll("[id]")].map((e) => e.id));
  if (ids.length) found.push(`repeated ids: ${ids}`);
  for (const area of ["main header", "main .panel", "body header"]) {
    for (const box of all(area)) {
      const filled = all("[data-variant=default]", box).length;
      if (filled > 1) found.push(`${filled} filled buttons in one ${area}`);
    }
  }
  for (const e of all("button, a, input, textarea, [role=button]")) {
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > innerWidth + 1) {
      let scroller = e.parentElement;
      while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement;
      if (!scroller) found.push(`cut off: ${e.textContent.slice(0, 30)}`);
    }
  }
  for (const e of all("body *")) {
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !e.closest("svg,.sr-only") && parseFloat(getComputedStyle(e).fontSize) < 12) found.push(`text under 12px: ${e.textContent.slice(0, 30)}`);
  }
  return found;
};

for (const [name, { seed = "full", allowed = [], actions }] of Object.entries(PAGES)) {
  test.describe(name, () => {
    test.use({ seed, allowed });
    for (const theme of ["light", "dark"]) {
      test(`${name}, ${theme}: every size`, async ({ page, account, browserName }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await open(page, name, account);
        const problems = [];
        for (const [width, height] of SIZES) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          for (const problem of await page.evaluate(inspect)) problems.push(`${width}: ${problem}`);
          if (browserName === "chromium") await page.screenshot({ path: `tests/screenshots/${name}-${width}-${theme}.png`, fullPage: true });
        }
        expect(problems).toEqual([]);
      });
      test(`${name}, ${theme}: accessible`, async ({ page, account }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await open(page, name, account);
        for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
          await page.setViewportSize(size);
          const { violations } = await new AxeBuilder({ page }).analyze();
          expect(violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target + " " + (n.any[0]?.message ?? "")).slice(0, 3)}`)).toEqual([]);
        }
      });
    }
    if (actions) {
      test(`${name}: buttons that start a task are where they belong`, async ({ page, account }) => {
        await open(page, name, account);
        const main = page.getByRole("main");
        for (const label of STARTERS) {
          await expect(main.getByRole("button", { name: label, exact: true }).or(main.getByRole("link", { name: label, exact: true })), label).toHaveCount(actions[label] ?? 0);
          await expect(page.getByRole("banner").getByText(label, { exact: true }).and(page.locator("a, button")), `top bar: ${label}`).toHaveCount(0);
        }
      });
    }
  });
}

test.describe("a failing request", () => {
  test.use({ allowed: ["Failed to load resource", "due to access control checks"] });
  test("loading and error states", async ({ page }) => {
    let broken = false;
    await page.route("**/api/tasks?*", (route) => (broken ? route.fulfill({ status: 200, json: { data: { items: [], page: 1, pages: 1, total: 0 } } }) : new Promise((done) => setTimeout(done, 800)).then(() => route.abort())));
    await page.goto("/dashboard/history");
    await expect(page.getByRole("status", { name: "Loading" })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
    broken = true;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("No tasks yet")).toBeVisible();
  });
});

test("the keyboard reaches everything and focus is visible", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari skips links with Tab unless the user turns that on");
  await open(page, "settings");
  let stops = 0;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const e = document.activeElement;
      const s = getComputedStyle(e);
      return e === document.body ? null : { name: e.tagName + e.textContent.slice(0, 20), visible: s.outlineStyle !== "none" || s.boxShadow !== "none" };
    });
    if (!focus) continue;
    stops++;
    expect(focus.visible, focus.name).toBe(true);
  }
  expect(stops).toBeGreaterThan(20);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("buttons and fields are at least 44 px", async ({ page, account, browserName }) => {
    test.skip(browserName !== "chromium", "Other engines do not report a coarse pointer here");
    await page.context().newCDPSession(page).then((cdp) => cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" }));
    for (const name of ["overview", "new-task", "history", "task-done", "workflows", "analytics", "settings"]) {
      await open(page, name, account);
      const small = await page.evaluate(() => matchMedia("(pointer: coarse)").matches && [...document.querySelectorAll("button, input, textarea, main li > a")].filter((e) => e.checkVisibility() && !e.closest("label")).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => (e.getAttribute("aria-label") ?? e.textContent) + Math.round(e.getBoundingClientRect().height)));
      expect(small, name).toEqual([]);
    }
  });
});
