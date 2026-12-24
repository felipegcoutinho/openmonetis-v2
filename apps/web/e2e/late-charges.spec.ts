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

test("a bill paid late records interest and fines in their own expense", async ({ page }) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Late payer",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  const people = await data<Array<{ id: string; role: string }>>(request, "/people");
  const categories = await data<
    Array<{ id: string; name: string; type: string; isSystem: boolean }>
  >(request, "/categories");
  const account = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  const today = brazilToday();
  const period = today.slice(0, 7);
  // Due on the first day of the month, so it is late unless today is that day.
  const dueDate = `${period}-01`;
  await data(request, "/transactions", {
    type: "expense",
    paymentMethod: "boleto",
    name: "Conta de luz",
    amount: 200,
    purchaseDate: dueDate,
    dueDate,
    isSettled: false,
    personId: people.find((person) => person.role === "admin")?.id,
    categoryId: categories.find((category) => category.type === "expense" && !category.isSystem)
      ?.id,
    accountId: account.id,
  });

  await page.goto("/transactions");
  const row = page
    .getByRole("row")
    .filter({ hasText: "Conta de luz" })
    .filter({ hasNotText: "Juros e multa ·" });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible()))
      await row.getByRole("button", { name: /Em aberto/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  if (today !== dueDate) await expect(dialog).toContainText(/Pago com \d+ dias? de atraso/);
  await expect(dialog.getByLabel("Valor dos juros e multa", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: /Juros e multa/ }).click();
  await dialog.getByLabel("Valor dos juros e multa", { exact: true }).fill("15,00");
  await expect(dialog.getByLabel("Categoria dos juros e multa")).toContainText("Juros e multas");
  await expect(dialog).toContainText(/Total debitado\s*R\$\s*215,00/);
  await dialog.getByRole("button", { name: "Confirmar baixa" }).click();
  await expect(dialog).toHaveCount(0);

  await expect(row).toContainText(/R\$\s*15,00 de juros e multa/);
  await expect(
    page.getByRole("row").filter({ hasText: "Juros e multa · Conta de luz" }),
  ).toHaveCount(1);
  const accounts = await data<Array<{ id: string; summary: { balance: number } }>>(
    request,
    `/accounts?period=${period}`,
  );
  expect(accounts.find((item) => item.id === account.id)?.summary.balance).toBe(-215);
});
