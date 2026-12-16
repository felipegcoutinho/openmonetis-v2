import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const HOLD_DURATION_MS = 1500;

async function signUp(page: Page) {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Account deletion user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
}

async function openDeleteDialog(page: Page) {
  await page.goto("/settings?tab=account-data");
  // Retry until hydration wires the button; a click before that is ignored.
  await expect(async () => {
    await page.getByRole("button", { name: "Excluir meu acesso" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel(/Digite EXCLUIR/).fill("EXCLUIR");
  return dialog.getByRole("button", { name: "Segure para excluir" });
}

test("deleting the access only happens after holding the button down", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUp(page);
  const holdButton = await openDeleteDialog(page);

  await expect(holdButton).toHaveAccessibleDescription("Mantenha pressionado para confirmar.");

  // A click, Enter in the field and a hold released early all leave the account in place.
  await holdButton.click();
  await page
    .getByRole("alertdialog")
    .getByLabel(/Digite EXCLUIR/)
    .press("Enter");
  await holdButton.hover();
  await page.mouse.down();
  await page.waitForTimeout(HOLD_DURATION_MS / 3);
  await page.mouse.up();
  await page.waitForTimeout(HOLD_DURATION_MS);
  await expect(page).toHaveURL(/\/settings/);
  expect(await (await page.request.get("/api/auth/get-session")).json()).not.toBeNull();

  await page.mouse.down();
  await expect(page).toHaveURL(/\/$/, { timeout: HOLD_DURATION_MS + 10_000 });
  await page.mouse.up();
  expect(await (await page.request.get("/api/auth/get-session")).json()).toBeNull();
});

test("the hold also works from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUp(page);
  const holdButton = await openDeleteDialog(page);

  await holdButton.focus();
  await page.keyboard.down("Space");
  await expect(page).toHaveURL(/\/$/, { timeout: HOLD_DURATION_MS + 10_000 });
  await page.keyboard.up("Space");
});
