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

/** One debit already registered by hand, one debit that is a transfer and one credit. */
const statement = `OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><SIGNONMSGSRSV1><SONRS><FI><ORG>Browser Bank</ORG><FID>1</FID></FI></SONRS></SIGNONMSGSRSV1><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>1</BANKID><ACCTID>2</ACCTID></BANKACCTFROM><BANKTRANLIST><DTSTART>20200101</DTSTART><DTEND>20200131</DTEND><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20200110</DTPOSTED><TRNAMT>-42.90</TRNAMT><FITID>market-1</FITID><MEMO>Mercado Bairro</MEMO></STMTTRN><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20200112</DTPOSTED><TRNAMT>-300.00</TRNAMT><FITID>ted-1</FITID><MEMO>TED reserva</MEMO></STMTTRN><STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20200115</DTPOSTED><TRNAMT>1000.00</TRNAMT><FITID>salary-1</FITID><MEMO>Salario</MEMO></STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

type Listing = {
  items: Array<{
    name: string;
    type: string;
    amount: number;
    accountId: string | null;
    sourceAccountId: string | null;
    destinationAccountId: string | null;
  }>;
};

async function upload(page: Page, destination: string) {
  await page.goto("/transactions/import");
  const review = page.getByText("Lançamentos do arquivo", { exact: true });
  // Retry until hydration wires the file input; a file chosen before that is ignored.
  await expect(async () => {
    if (!(await review.isVisible()))
      await page.locator("input[type=file]").setInputFiles({
        name: "extrato.ofx",
        mimeType: "application/x-ofx",
        buffer: Buffer.from(statement),
      });
    await expect(review).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("group", { name: "Conta ou cartão" }).getByRole("combobox").click();
  await page.getByRole("option", { name: new RegExp(destination) }).click();
}

test("statement review reconciles a registered row and imports another as a transfer", async ({
  page,
}) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Import user",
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
  const personId = people.find((person) => person.role === "admin")?.id;
  const expenseCategoryId = categories.find(
    (category) => category.type === "expense" && category.name === "Outras despesas",
  )?.id;
  const checking = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  const savings = await data<{ id: string }>(request, "/accounts", {
    name: "Reserva",
    type: "savings",
  });
  await data(request, "/transactions", {
    type: "expense",
    paymentMethod: "pix",
    name: "Mercado do bairro",
    amount: 42.9,
    purchaseDate: "2020-01-10",
    personId,
    categoryId: expenseCategoryId,
    accountId: checking.id,
    isSettled: true,
    settledDate: "2020-01-10",
  });

  await upload(page, "Conta corrente");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  // The hand-registered purchase is proposed for reconciliation instead of a second entry.
  await expect(rows.nth(0).getByText("Já registrado")).toBeVisible();

  const transferRow = rows.nth(1);
  await transferRow.getByRole("combobox", { name: "Tipo do lançamento" }).click();
  await page.getByRole("option", { name: "Transferência" }).click();
  await expect(transferRow.getByText("Transferência bancária")).toBeVisible();
  await transferRow.getByRole("combobox", { name: "Conta de destino" }).click();
  // The destination of the import itself is never offered as the other account.
  await expect(page.getByRole("option")).toHaveText([/Reserva$/]);
  await page.getByRole("option", { name: "Reserva" }).click();
  await expect(transferRow.getByRole("combobox", { name: "Conta de destino" })).toContainText(
    "Para: Reserva",
  );

  await page.getByRole("group", { name: "Categoria das receitas" }).getByRole("combobox").click();
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: /^Importar 3 lançamentos para Conta corrente/ }).click();
  await expect(page).toHaveURL(/\/transactions$/);

  const checkingListing = await data<Listing>(
    request,
    `/transactions?period=2020-01&pageSize=100&accountIds=${checking.id}`,
  );
  expect(
    checkingListing.items
      .map((item) => [item.name, item.type, item.amount])
      .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
  ).toEqual([
    ["Mercado do bairro", "expense", -42.9],
    ["Salario", "income", 1000],
    ["TED reserva", "transfer", -300],
  ]);
  const savingsListing = await data<Listing>(
    request,
    `/transactions?period=2020-01&pageSize=100&accountIds=${savings.id}`,
  );
  expect(savingsListing.items.map((item) => [item.name, item.type, item.amount])).toEqual([
    ["TED reserva", "transfer", 300],
  ]);
  // Both legs describe the same movement: from the statement account to the chosen one.
  expect(
    [...checkingListing.items, ...savingsListing.items]
      .filter((item) => item.type === "transfer")
      .map((item) => [item.sourceAccountId, item.destinationAccountId]),
  ).toEqual([
    [checking.id, savings.id],
    [checking.id, savings.id],
  ]);

  // Sending the same statement again recognises every row, the transfer included.
  await upload(page, "Conta corrente");
  await expect(page.getByText("Já importado", { exact: true })).toHaveCount(3);
});

test("transfer rows follow the destination and a card statement offers no transfer", async ({
  page,
}) => {
  const request = page.request;
  const signup = await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Card import user",
      email: `${randomUUID()}@example.test`,
      password: "browser-test-password-123",
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  const checking = await data<{ id: string }>(request, "/accounts", {
    name: "Conta corrente",
    type: "checking",
  });
  await data(request, "/accounts", { name: "Reserva", type: "savings" });
  await data(request, "/cards", {
    accountId: checking.id,
    name: "Cartão roxo",
    brand: "visa",
    closingDay: 20,
    dueDay: 25,
    limit: 1000,
  });
  await upload(page, "Conta corrente");
  const row = page.locator("tbody tr").nth(1);
  await row.getByRole("combobox", { name: "Tipo do lançamento" }).click();
  await page.getByRole("option", { name: "Transferência" }).click();
  await row.getByRole("combobox", { name: "Conta de destino" }).click();
  await page.getByRole("option", { name: "Reserva" }).click();

  // Choosing the other account as the destination clears it from the transfer row.
  await page.getByRole("group", { name: "Conta ou cartão" }).getByRole("combobox").click();
  await page.getByRole("option", { name: /Reserva/ }).click();
  await expect(row.getByRole("combobox", { name: "Conta de destino" })).toContainText(
    "Para: conta",
  );

  await row.getByRole("combobox", { name: "Tipo do lançamento" }).click();
  await page.getByRole("option", { name: "Despesa" }).click();
  await expect(row.getByRole("combobox", { name: "Conta de destino" })).toHaveCount(0);
  await expect(row.getByRole("combobox", { name: "Forma de pagamento" })).toBeVisible();

  // On a card statement a transfer row goes back to what the file says and cannot be chosen.
  await row.getByRole("combobox", { name: "Tipo do lançamento" }).click();
  await page.getByRole("option", { name: "Transferência" }).click();
  await page.getByRole("group", { name: "Conta ou cartão" }).getByRole("combobox").click();
  await page.getByRole("option", { name: /Cartão roxo/ }).click();
  await expect(row.getByRole("combobox", { name: "Tipo do lançamento" })).toContainText("Despesa");
  await row.getByRole("combobox", { name: "Tipo do lançamento" }).click();
  await expect(page.getByRole("option")).toHaveText([/Despesa/, /Receita/]);
  await page.keyboard.press("Escape");
});
