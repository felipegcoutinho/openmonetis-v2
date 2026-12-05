import assert from "node:assert/strict";
import test from "node:test";
import {
  assertPersonStatusAllowed,
  calculatePersonFinancialSummary,
  createAdminPersonDraft,
  createExternalPersonDraft,
  defaultAdminPersonAvatarUrl,
  type PersonFinancialEntry,
  PersonStatusRuleError,
} from "./people";

function entry(overrides: Partial<PersonFinancialEntry> = {}): PersonFinancialEntry {
  return {
    amount: -100,
    origin: "regular",
    paymentMethod: "pix",
    period: "2026-11",
    type: "expense",
    ...overrides,
  };
}

const periods = ["2026-09", "2026-10", "2026-11"];

test("the admin person can never be inactive, external people can", () => {
  assert.throws(() => assertPersonStatusAllowed("admin", "inactive"), PersonStatusRuleError);
  assert.doesNotThrow(() => assertPersonStatusAllowed("admin", "active"));
  assert.doesNotThrow(() => assertPersonStatusAllowed("external", "inactive"));
});

test("the admin person draft comes from the user, with defaults for blank values", () => {
  assert.deepEqual(
    createAdminPersonDraft(
      { id: "user", name: "  Ana  ", email: "ana@example.com", providerAvatarUrl: " https://a " },
      { avatarUrl: " /avatars/ana.png " },
    ),
    {
      userId: "user",
      name: "Ana",
      email: "ana@example.com",
      avatarUrl: "/avatars/ana.png",
      providerAvatarUrl: "https://a",
      note: null,
      role: "admin",
      status: "active",
    },
  );

  const blank = createAdminPersonDraft(
    { id: "user", name: "   ", email: "x@example.com", providerAvatarUrl: "  " },
    { avatarUrl: "  " },
  );
  assert.equal(blank.name, "Administrador");
  assert.equal(blank.avatarUrl, defaultAdminPersonAvatarUrl);
  assert.equal(blank.providerAvatarUrl, null);
});

test("an external person draft trims its fields and turns blank optional ones into null", () => {
  assert.deepEqual(
    createExternalPersonDraft({
      userId: "user",
      name: "  Bia ",
      email: "   ",
      avatarUrl: " /avatars/bia.png ",
      note: "  ",
      status: "inactive",
    }),
    {
      userId: "user",
      name: "Bia",
      email: null,
      avatarUrl: "/avatars/bia.png",
      providerAvatarUrl: null,
      note: null,
      role: "external",
      status: "inactive",
    },
  );
});

test("a person summary totals the month's expenses and its history in cents", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -0.1 }),
      entry({ amount: -0.2 }),
      entry({ amount: -50, period: "2026-10" }),
      entry({ amount: 1_000, type: "income" }),
    ],
    periods,
    "2026-11",
  );

  assert.equal(summary.period, "2026-11");
  assert.equal(summary.totalExpenses, 0.3);
  assert.deepEqual(
    summary.history.map(({ period, expenses, percentage }) => ({ period, expenses, percentage })),
    [
      { period: "2026-09", expenses: 0, percentage: 0 },
      { period: "2026-10", expenses: 50, percentage: 100 },
      { period: "2026-11", expenses: 0.3, percentage: 1 },
    ],
  );
  assert.deepEqual(
    summary.history.map((month) => ({
      period: month.period,
      nonZeroMethods: month.paymentMethods.filter((item) => item.amount > 0),
    })),
    [
      { period: "2026-09", nonZeroMethods: [] },
      { period: "2026-10", nonZeroMethods: [{ paymentMethod: "pix", amount: 50 }] },
      { period: "2026-11", nonZeroMethods: [{ paymentMethod: "pix", amount: 0.3 }] },
    ],
  );
});

test("a person summary splits every history month by payment method without negatives", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -120, paymentMethod: "credit_card", period: "2026-09" }),
      entry({ amount: -80, paymentMethod: "boleto", period: "2026-09" }),
      entry({
        amount: 50,
        origin: "refund",
        type: "income",
        paymentMethod: "pix",
        period: "2026-10",
      }),
      entry({ amount: -300, paymentMethod: "credit_card", period: "2026-11" }),
      entry({ amount: -50, paymentMethod: "boleto", period: "2026-11" }),
      entry({ amount: -25, paymentMethod: "pix", period: "2026-11" }),
    ],
    periods,
    "2026-11",
  );

  assert.equal(summary.history[0]?.paymentMethods.length, 7);
  assert.deepEqual(
    summary.history[0]?.paymentMethods.filter((item) => item.amount > 0),
    [
      { paymentMethod: "credit_card", amount: 120 },
      { paymentMethod: "boleto", amount: 80 },
    ],
  );
  assert.ok(summary.history[1]?.paymentMethods.every((item) => item.amount === 0));
  assert.deepEqual(
    summary.history[2]?.paymentMethods.filter((item) => item.amount > 0),
    [
      { paymentMethod: "credit_card", amount: 300 },
      { paymentMethod: "pix", amount: 25 },
      { paymentMethod: "boleto", amount: 50 },
    ],
  );
});

test("a person summary leaves out invoice and debt payments, balance adjustments and other periods", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -40 }),
      entry({ origin: "invoicePayment" }),
      entry({ origin: "recordedDebtPayment" }),
      entry({ origin: "accountBalanceAdjustment" }),
      entry({ period: "2026-12" }),
    ],
    periods,
    "2026-11",
  );

  assert.equal(summary.totalExpenses, 40);
});

test("refunds and positive invoice adjustments reduce the person's expenses", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -100, paymentMethod: "credit_card" }),
      entry({ amount: 30, origin: "refund", type: "income", paymentMethod: "credit_card" }),
      entry({ amount: 20, origin: "invoiceAdjustment", paymentMethod: "credit_card" }),
    ],
    periods,
    "2026-11",
  );

  assert.equal(summary.totalExpenses, 50);
  assert.equal(
    summary.paymentMethods.find((item) => item.paymentMethod === "credit_card")?.amount,
    50,
  );
});

test("a month where refunds exceed expenses never shows a negative total", () => {
  const summary = calculatePersonFinancialSummary(
    [entry({ amount: 80, origin: "refund", type: "income" })],
    periods,
    "2026-11",
  );

  assert.equal(summary.totalExpenses, 0);
  assert.equal(summary.history.at(-1)?.expenses, 0);
  assert.ok(summary.paymentMethods.every((item) => item.amount === 0 && item.percentage === 0));
});

test("a person summary splits the selected month by payment method with one decimal", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -100, paymentMethod: "pix" }),
      entry({ amount: -200, paymentMethod: "credit_card" }),
      entry({ amount: -999, paymentMethod: "pix", period: "2026-10" }),
    ],
    periods,
    "2026-11",
  );

  assert.deepEqual(
    summary.paymentMethods.map((item) => item.paymentMethod),
    ["credit_card", "debit_card", "pix", "cash", "boleto", "benefits", "bank_transfer"],
  );
  assert.deepEqual(
    summary.paymentMethods
      .filter((item) => item.amount > 0)
      .map((item) => [item.paymentMethod, item.amount, item.percentage]),
    [
      ["credit_card", 200, 66.7],
      ["pix", 100, 33.3],
    ],
  );
});

test("cross-method refunds keep payment-method amounts conserving totalExpenses and percentages <= 100", () => {
  const summary = calculatePersonFinancialSummary(
    [
      entry({ amount: -100, paymentMethod: "pix" }),
      entry({ amount: 50, origin: "refund", type: "income", paymentMethod: "credit_card" }),
    ],
    periods,
    "2026-11",
  );

  assert.equal(summary.totalExpenses, 50);
  const methodSum = summary.paymentMethods.reduce((sum, item) => sum + item.amount, 0);
  assert.equal(methodSum, 50);
  assert.ok(summary.paymentMethods.every((item) => item.percentage >= 0 && item.percentage <= 100));
  assert.deepEqual(
    summary.paymentMethods.filter((item) => item.amount > 0),
    [{ paymentMethod: "pix", amount: 50, percentage: 100 }],
  );
  const latestHistory = summary.history.at(-1);
  assert.equal(
    latestHistory?.paymentMethods.reduce((sum, item) => sum + item.amount, 0),
    latestHistory?.expenses,
  );
});
