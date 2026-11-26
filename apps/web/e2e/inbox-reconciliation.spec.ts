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

test("a capture already registered is flagged in the list, reconciled once and unlinked", async ({
  page,
}) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Inbox user",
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
  // Captures older than a year are refused, so the purchase happened ten days ago.
  const day = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const period = day.slice(0, 7);
  const account = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  await data(request, "/transactions", {
    type: "expense",
    paymentMethod: "pix",
    name: "Padaria Central",
    amount: 18.5,
    purchaseDate: day,
    personId: people.find((person) => person.role === "admin")?.id,
    categoryId: categories.find(
      (category) => category.type === "expense" && category.name === "Outras despesas",
    )?.id,
    accountId: account.id,
    isSettled: true,
    settledDate: day,
  });

  // Captures arrive from the Companion app with its own device token, not the web session.
  const { token } = await data<{ token: string }>(request, "/device-tokens", {
    name: "Browser phone",
  });
  for (const capture of [
    { name: "Padaria Central", amount: 18.5, text: "Pix de R$ 18,50 para PADARIA CENTRAL" },
    { name: "Livraria", amount: 99.9, text: "Compra de R$ 99,90 em LIVRARIA" },
  ]) {
    const response = await request.post("http://127.0.0.1:17001/api/inbox", {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        sourceApp: "com.nu.production",
        sourceAppName: "Nubank",
        originalText: capture.text,
        notificationTimestamp: `${day}T15:00:00.000Z`,
        parsedName: capture.name,
        parsedAmount: capture.amount,
      },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }

  await page.goto("/inbox");
  const bakery = page.locator("[data-slot=card]", { hasText: "Padaria Central" }).first();
  const bookshop = page.locator("[data-slot=card]", { hasText: "Livraria" }).first();
  // The card renders the badge once for each layout; only one of them is shown.
  await expect(bakery.getByText("Possível correspondência").filter({ visible: true })).toHaveCount(
    1,
  );
  await expect(bookshop).toBeVisible();
  await expect(bookshop.getByText(/correspondência/)).toHaveCount(0);

  await bakery.getByRole("button", { name: "Revisar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Já existe um lançamento parecido")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Criar novo lançamento" })).toBeVisible();
  await dialog.getByRole("radio").first().check();
  await dialog.getByRole("button", { name: "Conciliar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-slot=card]", { hasText: "Padaria Central" })).toHaveCount(0);

  type Listing = { items: Array<{ name: string }> };
  const transactions = await data<Listing>(request, `/transactions?period=${period}&pageSize=100`);
  expect(transactions.items.map((item) => item.name)).toEqual(["Padaria Central"]);

  await page.getByRole("tab", { name: /Confirmados/ }).click();
  const reconciled = page.locator("[data-slot=card]", { hasText: "Padaria Central" }).first();
  await expect(reconciled.getByText("Conciliado").filter({ visible: true })).not.toHaveCount(0);
  await reconciled.getByRole("button", { name: "Desfazer vínculo" }).click();
  const confirm = page.getByRole("alertdialog");
  if (await confirm.isVisible().catch(() => false))
    await confirm.getByRole("button", { name: /Desfazer/ }).click();
  await expect(page.locator("[data-slot=card]", { hasText: "Padaria Central" })).toHaveCount(0);

  await page.getByRole("tab", { name: /Pendentes/ }).click();
  await expect(
    page
      .locator("[data-slot=card]", { hasText: "Padaria Central" })
      .first()
      .getByText("Possível correspondência")
      .filter({ visible: true }),
  ).toHaveCount(1);
  const afterUnlink = await data<Listing>(request, `/transactions?period=${period}&pageSize=100`);
  expect(afterUnlink.items.map((item) => item.name)).toEqual(["Padaria Central"]);
});
