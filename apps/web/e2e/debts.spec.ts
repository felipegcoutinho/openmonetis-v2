import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page)).toEqual([]);
});

async function data<T>(request: APIRequestContext, path: string, body?: unknown): Promise<T> {
  const response =
    body === undefined
      ? await request.get(`/api-proxy${path}`)
      : await request.post(`/api-proxy${path}`, { data: body });
  expect(response.ok(), await response.text()).toBeTruthy();
  return (await response.json()).data;
}

function brazilToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

async function signUp(page: Page) {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Debt user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
}

test("a debt is registered, paid, renegotiated and paid by installment", async ({ page }) => {
  await signUp(page);
  const request = page.request;
  const account = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  const period = brazilToday().slice(0, 7);
  async function balance() {
    const list = await data<Array<{ id: string; summary: { balance: number } }>>(
      request,
      `/accounts?period=${period}`,
    );
    return list.find((item) => item.id === account.id)?.summary.balance;
  }

  await page.goto("/debts");
  await expect(page.getByText("Nenhuma dívida registrada")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible()))
      await page.getByRole("button", { name: "Nova dívida" }).first().click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await dialog.getByLabel("Credor ou descrição").fill("Loja Centro");
  await dialog.getByLabel("Valor original").fill("800,00");
  await dialog.getByLabel("Vencimento original").click();
  await page
    .getByRole("button", { name: /anterior|previous/i })
    .first()
    .click();
  await page.getByRole("gridcell", { name: "10" }).first().click();
  await dialog.getByLabel(/Valor cobrado hoje/).fill("1.050,00");

  // Payments of a debt not yet recorded need a category.
  await dialog.getByRole("button", { name: "Cadastrar" }).click();
  await expect(dialog.getByText("Escolha a categoria dos pagamentos.")).toBeVisible();
  await dialog.getByLabel("Categoria dos pagamentos").click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("button", { name: "Cadastrar" }).click();
  await expect(dialog).toHaveCount(0);

  const card = page.locator("[data-mobile-entity-card]").filter({ hasText: "Loja Centro" });
  await expect(card).toContainText("R$ 1.050,00");
  await expect(card).toContainText(/juros R\$\s*250,00/);
  expect(await balance(), "registering a debt moves no account").toBe(0);

  await card.getByRole("button", { name: "Pagar" }).click();
  await dialog.getByLabel("Valor pago").fill("50,00");
  await dialog.getByRole("button", { name: "Pagar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText("R$ 1.000,00");
  expect(await balance()).toBe(-50);

  await card.getByRole("button", { name: /Mais ações/ }).click();
  await page.getByRole("menuitem", { name: "Renegociar" }).click();
  await dialog.getByLabel("Total do acordo").fill("900,00");
  await dialog.getByLabel("Parcelas").fill("3");
  await dialog.getByLabel("Vencimento da 1ª parcela").click();
  await page.getByRole("gridcell", { name: "15" }).first().click();
  await expect(dialog.getByRole("region", { name: "Parcelas do acordo" })).toContainText(
    "R$ 300,00",
  );
  await dialog.getByRole("button", { name: "Registrar acordo" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText("Renegociada");
  await expect(card).toContainText("0 de 3 parcelas pagas");

  await card.getByRole("button", { name: "Pagar parcela 1" }).click();
  await expect(dialog).toContainText("Pagar parcela 1 de 3");
  await dialog.getByRole("button", { name: "Pagar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText("1 de 3 parcelas pagas");
  await expect(card).toContainText("R$ 600,00");
  expect(await balance()).toBe(-350);

  // Undo removes the latest installment payment together with its account movement.
  await card.getByRole("button", { name: "Histórico" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Desfazer último registro" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("parcela 1");
  await confirm.getByRole("button", { name: "Desfazer" }).click();
  await expect(sheet).toContainText("Desconto do acordo");
  await expect(sheet.getByText("Parcela 1 paga")).toHaveCount(0);
  expect(await balance()).toBe(-50);
});
