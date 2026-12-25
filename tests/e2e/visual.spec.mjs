import { expect, open, PAGES, test } from "./fixtures.mjs";

for (const [name, { seed = "full", allowed = [] }] of Object.entries(PAGES)) {
  test.describe(name, () => {
    test.use({ seed, allowed });
    for (const theme of ["light", "dark"]) {
      test(`${name}, ${theme}`, async ({ page, account }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        for (const [width, height] of [[390, 844], [834, 1194], [1440, 900], [1920, 1080]]) {
          await page.setViewportSize({ width, height });
          await open(page, name, account);
          await expect(page).toHaveScreenshot(`${name}-${width}-${theme}.png`, { mask: account ? [page.getByText(account.email), page.getByLabel("Email", { exact: true }), page.getByText(/^Expires in/)] : [] });
        }
      });
    }
  });
}
