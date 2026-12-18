import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const period = "2026-09";

type Purchase = { name: string; amount: number; purchaseDate: string; isSettled?: boolean };

const datedPurchases: Purchase[] = [
  { name: "Mercado", amount: 300, purchaseDate: `${period}-10` },
  { name: "Academia", amount: 100, purchaseDate: `${period}-20` },
  { name: "Farmácia", amount: 200, purchaseDate: `${period}-10` },
];

async function seedTransactions(page: Page, purchases = datedPurchases) {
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
  for (const purchase of purchases) {
    await data("/transactions", {
      isSettled: true,
      ...purchase,
      type: "expense",
      condition: "single",
      paymentMethod: "pix",
      period,
      personId: people.find((person) => person.role === "admin")?.id,
      categoryId: categories.find((category) => category.type === "expense")?.id,
      accountId: account.id,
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

test("what is still to come stays apart from the pages of the default order", async ({ page }) => {
  const dayFromToday = (days: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
      Date.now() + days * 86_400_000,
    );
  await seedTransactions(page, [
    { name: "Aluguel", amount: 900, purchaseDate: dayFromToday(20), isSettled: false },
    { name: "Internet", amount: 100, purchaseDate: dayFromToday(3), isSettled: false },
    ...["Padaria", "Mercado", "Farmácia", "Academia", "Cinema", "Livraria"].map((name, index) => ({
      name,
      amount: 20,
      purchaseDate: dayFromToday(-index),
    })),
  ]);
  const range = `dateStart=${dayFromToday(-6)}&dateEnd=${dayFromToday(20)}`;

  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(`/transactions?${range}&pageSize=5`);
  const rows = page.locator("tbody tr");
  const upcoming = page.getByRole("button", { name: "Próximos 2 lançamentos" });
  await expect(upcoming).toHaveAttribute("aria-expanded", "false");
  const firstPage = ["Até hoje", "Padaria", "Mercado", "Farmácia", "Academia", "Cinema"];
  await expect(rows).toContainText(["Próximos", ...firstPage]);
  await upcoming.click();
  await expect(rows).toContainText(["Próximos", "Internet", "Aluguel", ...firstPage]);

  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(rows).toContainText(["Próximos", "Internet", "Aluguel", "Até hoje", "Livraria"]);
  await upcoming.click();
  await expect(rows).toContainText(["Próximos", "Até hoje", "Livraria"]);

  await page.getByRole("columnheader", { name: "Valor" }).getByRole("button").click();
  await expect(upcoming).toHaveCount(0);
  await expect(rows.first()).toContainText("Aluguel");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/transactions?${range}`);
  await expect(detailButtons(page)).toHaveCount(6);
  await upcoming.click();
  await expect(detailButtons(page)).toHaveCount(8);
  await expect(detailButtons(page)).toContainText([/Internet/, /Aluguel/, /Padaria/]);
});
