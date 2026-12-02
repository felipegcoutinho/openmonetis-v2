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

function nextPeriod(period: string) {
  const [year, month] = period.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

type Occurrence = {
  name: string;
  purchaseDate: string;
  amount: number;
  isSettled: boolean;
  transferLeg: string | null;
  recurringRuleId: string | null;
  recurrenceFrequency: string | null;
};

test("a biweekly transfer created in the form repeats every 14 days and moves money once settled", async ({
  page,
}) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Transfer user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  const people = await data<Array<{ id: string; role: string }>>(request, "/people");
  const categories = await data<Array<{ id: string; name: string; type: string }>>(
    request,
    "/categories",
  );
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
    amount: 1000,
    purchaseDate: `${period}-01`,
    personId: people.find((person) => person.role === "admin")?.id,
    categoryId: categories.find((category) => category.type === "income")?.id,
    accountId: checking.id,
    isSettled: true,
    settledDate: `${period}-01`,
  });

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
  await dialog.getByLabel("Descrição").fill("Aporte na reserva");
  await dialog.getByLabel("Valor").fill("250,00");
  await field(page, "Conta de origem").getByRole("combobox").click();
  await page.getByRole("option", { name: /Conta corrente/ }).click();
  await field(page, "Conta de destino").getByRole("combobox").click();
  await page.getByRole("option", { name: /Reserva/ }).click();
  await field(page, "Repetição").getByRole("combobox").click();
  await page.getByRole("option", { name: /Recorrente/ }).click();
  await field(page, "Frequência").getByRole("combobox").click();
  await page.getByRole("option", { name: /Quinzenal/ }).click();
  await dialog.getByRole("button", { name: "Salvar transferência" }).click();
  await expect(dialog).toHaveCount(0);

  async function occurrences(of: string) {
    const listing = await data<{ items: Occurrence[] }>(
      request,
      `/transactions?period=${of}&pageSize=100`,
    );
    return listing.items
      .filter((item) => item.name === "Aporte na reserva")
      .sort((left, right) => left.purchaseDate.localeCompare(right.purchaseDate));
  }
  const thisMonth = await occurrences(period);
  const following = await occurrences(nextPeriod(period));
  const all = [...thisMonth, ...following];
  expect(all.length).toBeGreaterThanOrEqual(2);
  expect(new Set(all.map((item) => item.recurringRuleId)).size).toBe(1);
  for (const item of all)
    expect(item).toMatchObject({
      amount: 250,
      transferLeg: "both",
      recurrenceFrequency: "biweekly",
      isSettled: false,
    });
  expect(thisMonth[0]?.purchaseDate).toBe(today);
  const dates = all
    .map((item) => Date.parse(`${item.purchaseDate}T12:00:00Z`))
    .sort((left, right) => left - right);
  for (let index = 1; index < dates.length; index++)
    expect((dates[index] - dates[index - 1]) / 86_400_000).toBe(14);

  type Account = { id: string; summary: { balance: number } };
  async function balances() {
    const accounts = await data<Account[]>(request, `/accounts?period=${period}`);
    return [checking.id, savings.id].map(
      (id) => accounts.find((account) => account.id === id)?.summary.balance,
    );
  }
  expect(await balances(), "a pending occurrence does not move money").toEqual([1000, 0]);

  await page.reload();
  // The table sorts most recent first, so the last matching row is today's earliest occurrence.
  const row = page.getByRole("row").filter({ hasText: "Aporte na reserva" }).last();
  // The list marks the occurrence as recurring; a transfer settles in one click, without a dialog.
  await expect(row.getByText("Recorrente")).toBeVisible();
  await row.getByRole("button", { name: /Em aberto/ }).click();
  await expect(row.getByText("Realizada")).toBeVisible();
  await expect.poll(balances, { message: "settling moves the amount once" }).toEqual([750, 250]);
  const [settled, ...rest] = await occurrences(period);
  expect(settled?.purchaseDate).toBe(today);
  expect(settled?.isSettled).toBe(true);
  expect(rest.every((item) => !item.isSettled)).toBe(true);
});
