import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.mjs";
import { PASSWORD, seedUser } from "./seed.mjs";

test.use({ seed: null, allowed: ["400", "401", "409"] });
const fill = async (page, fields) => {
  for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value);
};
const errorOf = (page, label) => page.getByLabel(label, { exact: true }).locator("xpath=ancestor::div[label][1]").getByRole("alert");

test("sign up works", async ({ page }) => {
  await page.goto("/register");
  await fill(page, { Name: "New Pilot", Email: `new-${randomUUID().slice(0, 8)}@example.com`, Password: PASSWORD, "Confirm password": PASSWORD });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/dashboard");
});

test("sign up explains what is wrong, next to the field", async ({ page }) => {
  await page.goto("/register");
  const submit = page.getByRole("button", { name: "Create account" });
  await submit.click();
  await expect(errorOf(page, "Name")).toHaveText("Enter your name");
  await expect(errorOf(page, "Email")).toHaveText("Enter a valid email address");
  await expect(errorOf(page, "Password")).toHaveText("Use at least 10 characters");
  await fill(page, { Name: "Pilot", Email: "not-an-email", Password: "short", "Confirm password": "other" });
  await expect(page.getByText("Too short")).toBeVisible();
  await submit.click();
  await expect(errorOf(page, "Email")).toHaveText("Enter a valid email address");
  await expect(errorOf(page, "Password")).toHaveText("Use at least 10 characters");
  await fill(page, { Email: "pilot@example.com", Password: PASSWORD });
  await submit.click();
  await expect(errorOf(page, "Confirm password")).toHaveText("The passwords do not match");
  await expect(page).toHaveURL("/register");
});

test("sign up with a taken address", async ({ page }) => {
  const { email } = await seedUser("empty");
  await page.goto("/register");
  await fill(page, { Name: "Pilot", Email: email, Password: PASSWORD, "Confirm password": PASSWORD });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(errorOf(page, "Email")).toBeVisible();
  await expect(page).toHaveURL("/register");
});

test("sign in: empty, wrong and right", async ({ page }) => {
  const { email } = await seedUser("empty");
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Sign in" });
  await submit.click();
  await expect(errorOf(page, "Password")).toHaveText("Enter your password");
  const answers = [];
  for (const address of [email, "nobody-here@example.com"]) {
    await fill(page, { Email: address, Password: "wrong-password-1" });
    const reply = page.waitForResponse("**/api/auth/login");
    await submit.click();
    await reply;
    await expect(submit).toBeEnabled();
    answers.push(await page.locator("form > [role=alert]").textContent());
  }
  expect(answers[0]).toBe(answers[1]); // the same words whether or not the address has an account
  await fill(page, { Email: email, Password: PASSWORD });
  await submit.click();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  await page.goto("/login");
  await expect(page).toHaveURL("/dashboard");
});

test("the password can be shown", async ({ page }) => {
  await page.goto("/login");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("secret");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show characters" }).click();
  await expect(password).toHaveAttribute("type", "text");
});

test("forgot password confirms without saying whether the account exists", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  await page.getByLabel("Email").fill("nobody-here@example.com");
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("If nobody-here@example.com has an account");
});

test("a broken reset link is refused", async ({ page }) => {
  await page.goto("/reset-password#broken");
  await page.getByLabel("New password", { exact: true }).fill("another-password-2");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.locator("form > [role=alert]")).toBeVisible();
});
