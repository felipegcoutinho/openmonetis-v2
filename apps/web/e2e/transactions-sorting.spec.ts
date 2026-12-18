import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const period = "2026-09";

async function seedTransactions(page: Page) {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: {
      name: "Transaction sorting user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();

  async function data<T>(path: string, body?: unknown): Promise<T> {
    const response = body
      ? await page.request.post(`/api-proxy${path}`, { data: body })
      : await page.request.get(`/api-proxy${path}`);
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()).data;
  }

  const people = await data<Array<{ id: string; role: string }>>("/people");
  const categories = await data<Array<{ id: string; type: string }>>("/categories");
  const account = await data<{ id: string }>("/accounts", {
    name: "Conta de teste",
    type: "checking",
    logo: "/logos/itau.png",
    openingBalance: 5000,
  });
  const purchases = [
    { name: "Mercado", amount: 300, purchaseDate: `${period}-10` },
    { name: "Academia", amount: 100, purchaseDate: `${period}-20` },
    { name: "Farmácia", amount: 200, purchaseDate: `${period}-10` },
  ];
  for (const purchase of purchases) {
    await data("/transactions", {
      ...purchase,
      type: "expense",
      condition: "single",
      paymentMethod: "pix",
      period,
      personId: people.find((person) => person.role === "admin")?.id,
      categoryId: categories.find((category) => category.type === "expense")?.id,
      accountId: account.id,
      isSettled: true,
    });
  }
}

const detailButtons = (page: Page) => page.getByRole("button", { name: /^Ver detalhes de / });

test("desktop headers sort by description and amount and invert on the second click", async ({
  page,
}) => {
  await seedTransactions(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/transactions?period=${period}`);
  const rows = page.locator("tbody tr");
  const sorter = page.getByRole("combobox", { name: "Ordenar lançamentos", exact: true });
  const description = page.getByRole("columnheader", { name: "Descrição" });
  const amount = page.getByRole("columnheader", { name: "Valor" });
  const descriptionButton = description.getByRole("button");
  await expect(rows).toContainText(["Academia", "Farmácia", "Mercado"]);
  await expect(description).toHaveAttribute("aria-sort", "none");

  await amount.getByRole("button").click();
  await expect(rows).toContainText(["Mercado", "Farmácia", "Academia"]);
  await expect(amount).toHaveAttribute("aria-sort", "descending");
  await expect(sorter).toContainText("Maior valor");
  await amount.getByRole("button").click();
  await expect(rows).toContainText(["Academia", "Farmácia", "Mercado"]);
  await expect(amount).toHaveAttribute("aria-sort", "ascending");
  await expect(sorter).toContainText("Menor valor");

  await descriptionButton.focus();
  await page.keyboard.press("Enter");
  await expect(description).toHaveAttribute("aria-sort", "ascending");
  await expect(amount).toHaveAttribute("aria-sort", "none");
  await expect(sorter).toContainText("Descrição A–Z");
  await expect(descriptionButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows).toContainText(["Mercado", "Farmácia", "Academia"]);
  await expect(sorter).toContainText("Descrição Z–A");

  await sorter.click();
  await expect(page.getByRole("option")).toHaveText([
    "Mais recentes",
    "Mais antigos",
    "Vencimento",
    "Maior valor",
    "Menor valor",
    "Descrição A–Z",
    "Descrição Z–A",
  ]);
  await page.getByRole("option", { name: "Descrição A–Z", exact: true }).click();
  await expect(rows).toContainText(["Academia", "Farmácia", "Mercado"]);
  await expect(description).toHaveAttribute("aria-sort", "ascending");
});

test("mobile shows one dated list for amounts and descriptions and day headings for dates", async ({
  page,
}) => {
  await seedTransactions(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/transactions?period=${period}`);
  await expect(page.getByRole("heading", { name: /10 de setembro/ })).toBeVisible();

  await page.getByRole("combobox", { name: "Ordenar lançamentos", exact: true }).click();
  await page.getByRole("option", { name: "Maior valor", exact: true }).click();
  await expect(page.getByRole("heading", { name: /de setembro/ })).toHaveCount(0);
  await expect(detailButtons(page)).toContainText([
    /Mercado.*10 de set/,
    /Farmácia.*10 de set/,
    /Academia.*20 de set/,
  ]);

  await page.getByRole("combobox", { name: "Ordenar lançamentos", exact: true }).click();
  await page.getByRole("option", { name: "Descrição A–Z", exact: true }).click();
  await expect(detailButtons(page)).toContainText([/Academia/, /Farmácia/, /Mercado/]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
