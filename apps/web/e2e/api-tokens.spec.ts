import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("an API token is created, used through the public API, renewed and revoked", async ({
  page,
  playwright,
}) => {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "API token user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();

  const script = await playwright.request.newContext({ baseURL: "http://localhost:17002" });
  const readAccounts = async (token: string) => {
    const response = await script.get("/api/v1/accounts", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.status();
  };
  const dialog = page.getByRole("dialog");
  const readShownToken = async () => {
    const shown = await dialog.getByText(/^opma_[A-Za-z0-9_-]{43}$/).textContent();
    expect(shown).toBeTruthy();
    return shown ?? "";
  };

  await page.goto("/settings?tab=integrations");
  await expect(page.getByText("Nenhum token ativo.")).toBeVisible();
  // Retry until hydration wires the button; a click before that is ignored.
  await expect(async () => {
    await page.getByRole("button", { name: "Criar token" }).click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  await dialog.getByRole("button", { name: "Criar token" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Informe um nome com até 80 caracteres.");
  await expect(dialog.getByRole("radio", { name: /Só leitura/ })).toBeChecked();
  await dialog.getByLabel("Nome do token").fill("Agente de IA");
  await dialog.getByRole("radio", { name: /Leitura e escrita/ }).click();
  // Neither closing during the request nor a stray click may lose a secret shown only once.
  let releaseCreation = () => {};
  const creationReleased = new Promise<void>((resolve) => {
    releaseCreation = resolve;
  });
  await page.route("**/api-proxy/api-tokens", async (route) => {
    if (route.request().method() === "POST") await creationReleased;
    await route.continue();
  });
  await dialog.getByRole("button", { name: "Criar token" }).click();
  await expect(dialog.getByRole("button", { name: "Criando…" })).toBeVisible();
  await page.keyboard.press("Escape");
  releaseCreation();

  const token = await readShownToken();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  expect(await readAccounts(token)).toBe(200);
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(token)).toHaveCount(0);
  await expect(page.getByText("Leitura e escrita")).toBeVisible();

  await page.getByRole("button", { name: "Renovar token Agente de IA" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Renovar" }).click();
  const renewedToken = await readShownToken();
  expect(await readAccounts(token)).toBe(401);
  expect(await readAccounts(renewedToken)).toBe(200);
  await dialog.getByRole("button", { name: "Concluir" }).click();

  await page.getByRole("button", { name: "Revogar token Agente de IA" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revogar" }).click();
  await expect(page.getByText("Nenhum token ativo.")).toBeVisible();
  expect(await readAccounts(renewedToken)).toBe(401);
  await script.dispose();
});
