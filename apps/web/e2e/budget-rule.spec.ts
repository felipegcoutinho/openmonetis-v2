import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("budget rule classifies items, propagates installments, customizes targets and renders dashboard widget", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /uncontrolled|controlled/.test(message.text())) {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Budget Rule User",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();

  async function data<T>(path: string, body?: unknown): Promise<T> {
    const response =
      body === undefined
        ? await request.get(`/api-proxy${path}`)
        : await request.post(`/api-proxy${path}`, { data: body });
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()).data;
  }

  const people = await data<Array<{ id: string; role: string }>>("/people");
  const categories = await data<Array<{ id: string; name: string; type: string }>>("/categories");
  const personId = people.find((person) => person.role === "admin")?.id;
  const salaryCategoryId = categories.find(
    (category) => category.name === "Salário" && category.type === "income",
  )?.id;
  const housingCategoryId = categories.find(
    (category) => category.name === "Moradia" && category.type === "expense",
  )?.id;
  const leisureCategoryId = categories.find(
    (category) => category.name === "Lazer" && category.type === "expense",
  )?.id;

  const checking = await data<{ id: string }>("/accounts", {
    name: "Conta principal",
    type: "checking",
  });
  const investment = await data<{ id: string }>("/accounts", {
    name: "Reserva",
    type: "investment",
  });

  await data("/transactions", {
    name: "Salário",
    type: "income",
    condition: "single",
    paymentMethod: "pix",
    amount: 5000,
    purchaseDate: "2020-01-05",
    personId,
    accountId: checking.id,
    categoryId: salaryCategoryId,
    isSettled: true,
  });

  await data("/transactions", {
    name: "Aluguel",
    type: "expense",
    condition: "single",
    paymentMethod: "pix",
    amount: 2000,
    purchaseDate: "2020-01-06",
    personId,
    accountId: checking.id,
    categoryId: housingCategoryId,
    isSettled: true,
  });

  await data("/transactions", {
    name: "Viagem parcelada",
    type: "expense",
    condition: "installment",
    installmentCount: 3,
    paymentMethod: "pix",
    amount: 900,
    purchaseDate: "2020-01-08",
    personId,
    accountId: checking.id,
    categoryId: leisureCategoryId,
    isSettled: false,
  });

  await data("/transactions", {
    name: "Aporte Tesouro",
    type: "transfer",
    condition: "single",
    paymentMethod: "bank_transfer",
    amount: 1000,
    purchaseDate: "2020-01-10",
    personId,
    sourceAccountId: checking.id,
    destinationAccountId: investment.id,
    isSettled: true,
  });

  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/budget-rule?period=2020-01");

  await expect(page.getByRole("heading", { name: "Regra 50/30/20", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo da composição da receita" })).toContainText(
    /5\.000,00/,
  );

  // Quick-classify Aluguel via suggestion and Viagem parcelada as Desejo
  const rentRow = page.locator("li", { hasText: "Aluguel" });
  await rentRow.getByRole("button", { name: "Essencial", exact: true }).click();

  const tripRow = page.locator("li", { hasText: "Viagem parcelada" });
  await tripRow.getByRole("button", { name: "Desejo", exact: true }).click();

  const transferRow = page.locator("li", { hasText: "Aporte Tesouro" });
  await transferRow.getByRole("button", { name: "Poupança", exact: true }).click();

  const pillars = page.getByRole("region", { name: "Pilares da regra" });
  await expect(pillars).toContainText("40%");
  await expect(pillars).toContainText("6%");
  await expect(pillars).toContainText("20%");

  // Income tab shows Salário as Base 100%
  await page.getByRole("tab", { name: /^Receitas/ }).click();
  await expect(page.locator("li", { hasText: "Salário" })).toContainText("Base 100%");

  // Customize rule to 60/20/20 via preset
  await page.getByRole("button", { name: "Personalizar (50/30/20)" }).click();
  await page.getByRole("button", { name: /60 \/ 20 \/ 20/ }).click();
  await page.getByRole("button", { name: "Salvar proporção" }).click();
  await expect(page.getByRole("heading", { name: "Regra 60/20/20", exact: true })).toBeVisible();

  // Verify installment classification propagated to 2020-02
  await page.goto("/budget-rule?period=2020-02");
  await expect(page.getByRole("region", { name: "Pilares da regra" })).toContainText("300,00");

  // Verify Dashboard widget renders with updated rule title and link
  await page.goto("/dashboard?period=2020-01");
  await expect(page.getByRole("link", { name: /Abrir regra 60\/20\/20/ })).toBeVisible();

  expect(errors).toEqual([]);
});
