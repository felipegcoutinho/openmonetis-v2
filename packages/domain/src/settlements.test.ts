import assert from "node:assert/strict";
import test from "node:test";
import {
  canReceiveLateCharge,
  getAmountPaidWithLateCharge,
  getDaysPaidLate,
  getOccurrenceAmount,
  isOccurrencePosted,
  planLateCharge,
  planSettlement,
  SettlementError,
} from "./settlements";
import { deriveTransactionPostingDate, deriveTransactionPostingPeriod } from "./transactions";

test("effective settlement preserves sign and allocates rounding cents exactly", () => {
  const plan = planSettlement({
    expectedAmount: -300,
    amount: 299.99,
    date: "2026-10-10",
    today: "2026-10-12",
    allocations: [
      { personId: "a", amount: -100, role: "admin" },
      { personId: "b", amount: -100 },
      { personId: "c", amount: -100 },
    ],
  });
  assert.equal(plan.amount, "-299.99");
  assert.equal(
    plan.allocations.reduce((sum, share) => sum + Math.round(Number(share.amount) * 100), 0),
    -29999,
  );
  const rule = {
    occurrenceOverrides: {
      "2026-10-01": { isSettled: true, amount: plan.amount, allocations: plan.allocations },
    },
  };
  assert.equal(getOccurrenceAmount(rule, "2026-10-01", -300), -299.99);
  assert.equal(getOccurrenceAmount(rule, "2026-11-01", -300), -300);
  assert.equal(
    getOccurrenceAmount(rule, "2026-10-01", -100, "admin"),
    Number(plan.allocations[0].amount),
  );
  assert.equal(
    getOccurrenceAmount(
      { occurrenceOverrides: { "2026-10-01": { isSettled: false, amount: plan.amount } } },
      "2026-10-01",
      -300,
    ),
    -300,
  );
});
test("future dates and invalid actual amounts fail in domain", () => {
  const input = {
    expectedAmount: 100,
    date: "2026-10-13",
    today: "2026-10-12",
    allocations: [{ personId: "a", amount: 100 }],
  };
  assert.throws(() => planSettlement(input), SettlementError);
  for (const amount of [0, -1, Infinity, 0.001, 1.001])
    assert.throws(() => planSettlement({ ...input, date: input.today, amount }), SettlementError);
});
test("cash posting uses effective date for income and expense, legacy dates remain fallback", () => {
  const input = {
    paymentMethod: "pix" as const,
    purchaseDate: "2026-10-01",
    period: "2026-10",
    settledDate: "2026-09-30",
    isSettled: true,
  };
  assert.equal(deriveTransactionPostingDate(input), "2026-09-30");
  assert.equal(deriveTransactionPostingPeriod(input), "2026-09");
  assert.equal(deriveTransactionPostingDate({ ...input, settledDate: null }), "2026-10-01");
  assert.equal(deriveTransactionPostingDate({ ...input, isSettled: false }), null);
});

test("settlements conserve every cent for income and expenses across small and maximum amounts", () => {
  for (const sign of [-1, 1]) {
    for (const amount of [0.01, 0.02, 0.03, 0.99, 1.01, 100.01, 999_999_999.99]) {
      for (const weights of amount < 0.99
        ? [[1]]
        : [[1], [1, 1], [1, 2, 7], [33.33, 33.33, 33.34]]) {
        const allocations = weights.map((weight, index) => ({
          personId: `person-${index}`,
          amount: sign * weight,
        }));
        const before = structuredClone(allocations);
        const plan = planSettlement({
          expectedAmount: sign * 100,
          amount,
          date: "2020-02-29",
          today: "2020-02-29",
          allocations,
        });
        const cents = plan.allocations.map((share) => Math.round(Number(share.amount) * 100));
        assert.equal(
          cents.reduce((sum, value) => sum + value, 0),
          sign * Math.round(amount * 100),
        );
        assert.equal(Number(plan.amount), sign * amount);
        assert.ok(cents.every((value) => sign * value >= 0));
        assert.deepEqual(
          plan.allocations.map((share) => share.personId),
          allocations.map((share) => share.personId),
        );
        assert.deepEqual(allocations, before);
      }
    }
  }
});

test("settlements reject missing allocations, nonfinite amounts and values above the limit", () => {
  const input = {
    expectedAmount: -100,
    date: "2020-01-10",
    today: "2020-01-10",
    allocations: [{ personId: "owner", amount: -100 }],
  };
  assert.throws(() => planSettlement({ ...input, allocations: [] }), {
    code: "INVALID_SETTLEMENT_ALLOCATION",
  });
  for (const amount of [NaN, -Infinity, 1_000_000_000]) {
    assert.throws(() => planSettlement({ ...input, amount }), {
      code: "INVALID_SETTLEMENT_AMOUNT",
    });
  }
});

test("settlement allocation failures use a typed domain error", () => {
  assert.throws(
    () =>
      planSettlement({
        expectedAmount: -10,
        amount: 0.01,
        date: "2020-01-10",
        today: "2020-01-10",
        allocations: [
          { personId: "owner", amount: -5 },
          { personId: "guest", amount: -5 },
        ],
      }),
    { code: "INVALID_SETTLEMENT_ALLOCATION" },
  );
});

const lateBill = {
  type: "expense" as const,
  origin: "regular" as const,
  paymentMethod: "boleto" as const,
  cardId: null,
  name: "Conta de luz",
};
const lateChargeCategory = { type: "expense" as const, isSystem: false };

test("late charges become an expense on the payment date and in its month", () => {
  assert.deepEqual(
    planLateCharge({
      source: lateBill,
      amount: 15.5,
      settledDate: "2026-12-02",
      category: lateChargeCategory,
    }),
    {
      amount: "-15.50",
      name: "Juros e multa · Conta de luz",
      purchaseDate: "2026-12-02",
      period: "2026-12",
    },
  );
  const longName = planLateCharge({
    source: { ...lateBill, name: "x".repeat(160) },
    amount: 1,
    settledDate: "2026-12-02",
    category: lateChargeCategory,
  }).name;
  assert.equal(longName.length, 160);
});

test("late charges are refused outside a bill paid from an account", () => {
  assert.equal(canReceiveLateCharge(lateBill), true);
  for (const source of [
    { ...lateBill, type: "income" as const },
    { ...lateBill, type: "transfer" as const },
    { ...lateBill, origin: "invoicePayment" as const },
    { ...lateBill, paymentMethod: "credit_card" as const },
    { ...lateBill, cardId: "card" },
    { ...lateBill, paymentMethod: null },
  ]) {
    assert.equal(canReceiveLateCharge(source), false);
    assert.throws(
      () =>
        planLateCharge({
          source: { ...source, name: "Conta" },
          amount: 10,
          settledDate: "2026-12-02",
          category: lateChargeCategory,
        }),
      (error: unknown) =>
        error instanceof SettlementError && error.code === "LATE_CHARGE_UNSUPPORTED",
    );
  }
});

test("late charges need a valid amount and an expense category the user picked", () => {
  for (const amount of [0, -1, 0.001, Number.NaN, 1_000_000_000])
    assert.throws(
      () =>
        planLateCharge({
          source: lateBill,
          amount,
          settledDate: "2026-12-02",
          category: lateChargeCategory,
        }),
      (error: unknown) =>
        error instanceof SettlementError && error.code === "INVALID_LATE_CHARGE_AMOUNT",
    );
  for (const category of [
    null,
    { type: "income" as const, isSystem: false },
    { type: "expense" as const, isSystem: true },
  ])
    assert.throws(
      () => planLateCharge({ source: lateBill, amount: 10, settledDate: "2026-12-02", category }),
      (error: unknown) =>
        error instanceof SettlementError && error.code === "LATE_CHARGE_CATEGORY_INVALID",
    );
});

test("days paid late count from the due date", () => {
  assert.equal(getDaysPaidLate("2026-11-10", "2026-11-22"), 12);
  assert.equal(getDaysPaidLate("2026-11-10", "2026-11-10"), 0);
  assert.equal(getDaysPaidLate("2026-11-10", "2026-11-01"), 0);
  assert.equal(getDaysPaidLate(null, "2026-11-22"), 0);
  assert.equal(getDaysPaidLate("2026-02-25", "2026-03-02"), 5);
});

test("the amount paid adds the charges in cents", () => {
  assert.equal(getAmountPaidWithLateCharge(200, 15), 215);
  assert.equal(getAmountPaidWithLateCharge(0.1, 0.2), 0.3);
  assert.equal(getAmountPaidWithLateCharge(200, 0), 200);
  assert.equal(getAmountPaidWithLateCharge(200, Number.NaN), 200);
});

test("an occurrence is posted once confirmed, or on a card from its purchase date on", () => {
  const today = "2026-09-15";
  const account = { paymentMethod: "pix" as const, isSettled: false };
  assert.equal(isOccurrencePosted(account, "2026-09-10", today), false);
  assert.equal(
    isOccurrencePosted(
      { ...account, occurrenceOverrides: { "2026-09-10": { isSettled: true } } },
      "2026-09-10",
      today,
    ),
    true,
  );
  assert.equal(isOccurrencePosted({ ...account, isSettled: true }, "2026-09-10", today), true);
  assert.equal(
    isOccurrencePosted(
      {
        ...account,
        isSettled: true,
        occurrenceOverrides: { "2026-09-10": { isSettled: false } },
      },
      "2026-09-10",
      today,
    ),
    false,
  );

  const card = { paymentMethod: "credit_card" as const, isSettled: null };
  assert.equal(isOccurrencePosted(card, "2026-09-15", today), true);
  assert.equal(isOccurrencePosted(card, "2026-09-16", today), false);
});
