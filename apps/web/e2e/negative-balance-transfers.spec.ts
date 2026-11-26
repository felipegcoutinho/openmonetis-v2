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

function field(page: Page, legend: string) {
  return page
    .getByRole("dialog")
    .locator("fieldset")
    .filter({ has: page.locator("legend", { hasText: new RegExp(`^${legend}$`) }) });
}

function brazilToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

async function openTransferDialog(page: Page) {
  await page.goto("/transactions");
  const dialog = page.getByRole("dialog");
  const transferItem = page.getByRole("menuitem", { name: "Nova transferência" });
  // Retry until hydration wires the menu, but never click again once the dialog is open.
  await expect(async () => {
    if (!(await dialog.isVisible())) {
      if (!(await transferItem.isVisible()))
        await page.getByRole("button", { name: "Outros tipos de lançamento" }).click();
      await transferItem.click({ timeout: 1000 });
    }
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  return dialog;
}

test("an account that allows a negative balance settles a transfer the balance does not cover", async ({
  page,
}) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Overdraft user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  const people = await data<Array<{ id: string; role: string }>>(request, "/people");
  const categories = await data<Array<{ id: string; type: string }>>(request, "/categories");
  const checking = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  const savings = await data<{ id: string }>(request, "/accounts", {
    name: "Reserva",
    type: "savings",
  });
  const today = brazilToday();
  const period = today.slice(0, 7);
  await data(request, "/transactions", {
    type: "income",
    paymentMethod: "pix",
    name: "Salário",
    amount: 100,
    purchaseDate: `${period}-01`,
    personId: people.find((person) => person.role === "admin")?.id,
    categoryId: categories.find((category) => category.type === "income")?.id,
    accountId: checking.id,
    isSettled: true,
    settledDate: `${period}-01`,
  });

  type Account = { id: string; allowNegativeBalance: boolean; summary: { balance: number } };
  async function accounts() {
    const list = await data<Account[]>(request, `/accounts?period=${period}`);
    return [checking.id, savings.id].map((id) => list.find((account) => account.id === id));
  }
  async function balances() {
    return (await accounts()).map((account) => account?.summary.balance);
  }

  // The account lists show each account's current balance.
  let dialog = await openTransferDialog(page);
  await dialog.getByLabel("Descrição").fill("Cobrir cheque especial");
  await dialog.getByLabel("Valor").fill("150,00");
  await field(page, "Conta de origem").getByRole("combobox").click();
  await page.getByRole("option", { name: /Conta corrente.*R\$\s*100,00/ }).click();
  await field(page, "Conta de destino").getByRole("combobox").click();
  await page.getByRole("option", { name: /Reserva.*R\$\s*0,00/ }).click();
  await expect(dialog.getByText(/permite saldo negativo/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Salvar transferência" }).click();
  await expect(dialog).toHaveCount(0);

  // While the option is off, settling is refused and the message points to it.
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "Cobrir cheque especial" }).first();
  await row.getByRole("button", { name: /Em aberto/ }).click();
  await expect(
    page.locator("[data-sonner-toast]").filter({ hasText: /Permitir saldo negativo/ }),
  ).toBeVisible();
  await expect(row.getByText("Realizada")).toHaveCount(0);
  expect(await balances(), "a refused transfer moves nothing").toEqual([100, 0]);

  // The option is turned on in the account form.
  await page.goto("/accounts");
  await page
    .locator("[data-slot=card]", { hasText: "Conta corrente" })
    .first()
    .getByRole("button", { name: /Editar/ })
    .first()
    .click();
  const accountForm = page.getByRole("dialog");
  const option = accountForm.getByRole("checkbox", { name: "Permitir saldo negativo" });
  await expect(option).not.toBeChecked();
  await option.click();
  await accountForm
    .getByRole("button", { name: /Salvar|Atualizar/ })
    .first()
    .click();
  await expect(accountForm).toHaveCount(0);
  await expect
    .poll(async () => (await accounts()).map((account) => account?.allowNegativeBalance))
    .toEqual([true, false]);

  // The transfer form now tells that the source account allows it.
  dialog = await openTransferDialog(page);
  await field(page, "Conta de origem").getByRole("combobox").click();
  await page.getByRole("option", { name: /Conta corrente/ }).click();
  await expect(dialog.getByText(/permite saldo negativo/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Settling goes through and leaves the source account negative.
  await page.goto("/transactions");
  await row.getByRole("button", { name: /Em aberto/ }).click();
  await expect(row.getByText("Realizada")).toBeVisible();
  await expect
    .poll(balances, { message: "the transfer moves the full amount" })
    .toEqual([-50, 150]);

  // The account list shows the negative balance.
  dialog = await openTransferDialog(page);
  await field(page, "Conta de origem").getByRole("combobox").click();
  await expect(page.getByRole("option", { name: /Conta corrente.*-R\$\s*50,00/ })).toBeVisible();
});
