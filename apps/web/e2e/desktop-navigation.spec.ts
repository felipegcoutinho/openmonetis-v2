import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1440, height: 900 } });

test("the desktop menu closes after following one of its links and opens again", async ({
  page,
}) => {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Desktop navigation user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();

  await page.goto("/dashboard");
  const navigation = page.getByRole("navigation", { name: "Navegação principal", exact: true });
  const openMenu = page.locator('[data-slot="navigation-menu-content"]');

  for (const { section, href } of [
    { section: "Finanças", href: "/budgets" },
    { section: "Organização", href: "/tags" },
    { section: "Relatórios", href: "/reports/commitments" },
    { section: "Lançamentos", href: "/transactions" },
  ]) {
    const link = openMenu.locator(`a[href^="${href}"]`).first();
    // The first hover may land before hydration, when the trigger does not react yet.
    await expect(async () => {
      await page.mouse.move(0, 890);
      await navigation.getByRole("button", { name: section }).hover();
      await expect(link).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await link.click();

    await expect(page).toHaveURL(new RegExp(href));
    await expect(openMenu).toHaveCount(0);
  }
});
