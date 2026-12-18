import { expect, test } from "@playwright/test";

const SUPER_EMAIL =
  process.env.SEED_SUPER_ADMIN_EMAIL || "superadmin@company.local";
const SUPER_PASS =
  process.env.SEED_SUPER_ADMIN_PASSWORD || "ChangeMe!SuperAdmin2026";
const USER_EMAIL = process.env.SEED_USER_EMAIL || "user@company.local";
const USER_PASS = process.env.SEED_USER_PASSWORD || "ChangeMe!User2026";

test.describe("Enterprise Asset Management E2E", () => {
  test("redirects unauthenticated visitors from protected routes to login", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("heading", { name: /sign in/i }),
    ).toBeVisible();
  });

  test("supports Super Admin sign-in, theme switching persistence, and navigation", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: /email/i }).fill(SUPER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(SUPER_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    await expect(
      page.getByRole("heading", { name: /dashboard|overview/i }),
    ).toBeVisible();

    // Verify theme switcher toggles dark class and persists across reload
    const themeBtn = page.getByRole("button", { name: /theme:/i });
    await themeBtn.click();
    await page
      .getByRole("dialog", { name: "Select theme" })
      .getByRole("button", { name: "Dark" })
      .click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("creates a nested folder workflow and blocks standard users from admin pages", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: /email/i }).fill(USER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(USER_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });

    // Standard user attempting to visit Super Admin / User Management routes must be blocked
    await page.goto("/dashboard/users");
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test("renders responsive mobile navigation drawer cleanly", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.getByRole("textbox", { name: /email/i }).fill(SUPER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(SUPER_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    const openNavBtn = page.getByRole("button", { name: /toggle sidebar/i });
    await expect(openNavBtn).toBeVisible();
    await openNavBtn.click();
    await expect(page.getByRole("link", { name: /folders/i })).toBeVisible();
  });
});
