import assert from "node:assert/strict";
import test from "node:test";
import { AccountPeriodQuerySchema, AddAccountYieldInputSchema } from "./accounts";
import { ListInvoicesQuerySchema, UpdateInvoiceDatesInputSchema } from "./invoices";
import { McpPeriodInputSchema, McpSearchTransactionsInputSchema } from "./mcp";
import { RecurringExpenseParamsSchema } from "./recurring-expenses";
import {
  ListTransactionsQuerySchema,
  TransactionInputSchema,
  TransactionOutputSchema,
} from "./transactions";

const id = "10000000-0000-4000-8000-000000000001";
const transaction = {
  type: "expense",
  condition: "recurring",
  recurrenceFrequency: "monthly",
  paymentMethod: "pix",
  name: "Aluguel",
  amount: 10,
  personId: id,
  accountId: id,
  categoryId: id,
};

/** Each entry point that starts a month-by-month expansion or synchronization. */
const dateInputs: Record<string, (date: string) => boolean> = {
  "transaction purchase date": (purchaseDate) =>
    TransactionInputSchema.safeParse({ ...transaction, purchaseDate }).success,
  "transaction date filter": (date) =>
    ListTransactionsQuerySchema.safeParse({ dateStart: date, dateEnd: date }).success,
  "MCP transaction date filter": (date) =>
    McpSearchTransactionsInputSchema.safeParse({ dateStart: date, dateEnd: date }).success,
  "recurring occurrence path": (purchaseDate) =>
    RecurringExpenseParamsSchema.safeParse({ id, purchaseDate }).success,
  "account yield": (date) =>
    AddAccountYieldInputSchema.safeParse({ mode: "amount", amount: 10, date }).success,
};

const periodInputs: Record<string, (period: string) => boolean> = {
  accounts: (period) => AccountPeriodQuerySchema.safeParse({ period }).success,
  invoices: (period) => ListInvoicesQuerySchema.safeParse({ period }).success,
  transactions: (period) => ListTransactionsQuerySchema.safeParse({ period }).success,
  MCP: (period) => McpPeriodInputSchema.safeParse({ period }).success,
};

for (const [name, accepts] of Object.entries(dateInputs)) {
  test(`${name} accepts only dates from 1900 to 2100`, () => {
    for (const date of ["1900-01-01", "2026-07-15", "2100-12-31"])
      assert.equal(accepts(date), true, date);
    for (const date of ["1000-01-01", "1899-12-31", "2101-01-01", "9999-12-31"])
      assert.equal(accepts(date), false, date);
  });
}

for (const [name, accepts] of Object.entries(periodInputs)) {
  test(`${name} period accepts only months from 1900 to 2100`, () => {
    for (const period of ["1900-01", "2026-07", "2100-12"])
      assert.equal(accepts(period), true, period);
    for (const period of ["1000-01", "1899-12", "2101-01", "9999-12"])
      assert.equal(accepts(period), false, period);
  });
}

test("invoice dates outside the supported range are rejected", () => {
  assert.equal(
    UpdateInvoiceDatesInputSchema.safeParse({ closingDate: "9999-12-30", dueDate: "9999-12-31" })
      .success,
    false,
  );
});

test("records saved before the limit stay readable", () => {
  const { purchaseDate, period } = TransactionOutputSchema.shape;
  assert.equal(purchaseDate.safeParse("1000-01-01").success, true);
  assert.equal(period.safeParse("9999-12").success, true);
});
