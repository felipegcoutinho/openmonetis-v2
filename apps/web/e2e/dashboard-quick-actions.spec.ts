import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

async function signUp(page: Page) {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Quick actions user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
}

async function savedExpanded(page: Page) {
  const response = await page.request.get("/api-proxy/preferences");
  return (await response.json()).data.dashboardQuickActionsExpanded;
}

test("the desktop quick actions start open, fold into their toggle and remember it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUp(page);
  await page.goto("/dashboard");

  const income = page.getByRole("button", { name: "Nova receita", exact: true });
  const fold = page.getByRole("button", { name: "Recolher ações rápidas" });
  const unfold = page.getByRole("button", { name: "Mostrar ações rápidas" });
  await expect(income).toBeVisible();
  await expect(fold).toHaveAttribute("aria-expanded", "true");

  // Retry until hydration wires the button; a click before that is ignored. The same button
  // stays focused as it turns from "fold" into "unfold".
  await expect(async () => {
    if (await fold.isVisible()) await fold.click();
    await expect(unfold).toBeFocused({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(income).toBeHidden();
  await expect(unfold).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => savedExpanded(page)).toBe(false);

  await page.reload();
  await expect(unfold).toBeVisible();
  await expect(income).toBeHidden();
  await expect(async () => {
    if (await unfold.isVisible()) await unfold.click();
    await expect(income).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(fold).toBeFocused();
  await expect.poll(() => savedExpanded(page)).toBe(true);
});
