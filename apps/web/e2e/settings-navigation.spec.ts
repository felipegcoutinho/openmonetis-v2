import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

async function signUp(page: Page) {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Settings navigation user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("settings open on a section list and each section has its own page", async ({ page }) => {
    await signUp(page);
    await page.goto("/settings");

    const sections = page.getByRole("navigation", { name: "Seções de ajustes" });
    await expect(sections).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);

    await sections.getByRole("link", { name: /Segurança/ }).click();
    await expect(page).toHaveURL(/tab=security/);
    await expect(page.getByRole("heading", { level: 1, name: "Segurança" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Senha de acesso" })).toBeVisible();
    await expect(page.getByRole("tab").first()).toBeHidden();

    await page.getByRole("link", { name: "Ajustes" }).click();
    await expect(sections).toBeVisible();
  });
});

test("settings keep the section tabs on a desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUp(page);
  await page.goto("/settings");

  await expect(page.getByRole("navigation", { name: "Seções de ajustes" })).toBeHidden();
  // Retry until hydration wires the tabs; a click before that is ignored.
  await expect(async () => {
    await page.getByRole("tab", { name: "Segurança" }).click();
    await expect(page).toHaveURL(/tab=security/, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Senha de acesso" })).toBeVisible();
});
