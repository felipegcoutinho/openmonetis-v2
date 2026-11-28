import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateExternalInstallmentAllocationTotal,
  calculateExternalInstallmentTotal,
  canReviewExternalExpense,
  canUpdateExternalExpenseSnapshot,
  type ExternalExpenseSnapshot,
  preserveExternalExpenseInstallmentBoundary,
  selectNewExternalExpenseAssignmentKeys,
} from "./external-expenses";

function snapshot(overrides: Partial<ExternalExpenseSnapshot> = {}): ExternalExpenseSnapshot {
  return {
    name: "Notebook",
    amount: "100.00",
    purchaseDate: "2026-10-05",
    period: "2026-11",
    dueDate: "2026-11-10",
    paymentMethod: "credit_card",
    condition: "installment",
    installmentCount: 10,
    currentInstallment: 3,
    sourceLabel: "Ana",
    ...overrides,
  };
}

test("only pending or ignored external expenses receive new snapshots", () => {
  assert.equal(canUpdateExternalExpenseSnapshot("pending"), true);
  assert.equal(canUpdateExternalExpenseSnapshot("ignored"), true);
  assert.equal(canUpdateExternalExpenseSnapshot("imported"), false);
});

test("pending expenses can be ignored and only ignored ones restored", () => {
  assert.equal(canReviewExternalExpense("pending", "ignore"), true);
  assert.equal(canReviewExternalExpense("ignored", "ignore"), false);
  assert.equal(canReviewExternalExpense("imported", "ignore"), false);
  assert.equal(canReviewExternalExpense("ignored", "restore"), true);
  assert.equal(canReviewExternalExpense("pending", "restore"), false);
  assert.equal(canReviewExternalExpense("imported", "restore"), false);
});

test("a snapshot never moves an installment series back to an earlier installment", () => {
  const current = snapshot();
  const next = snapshot({
    name: "Notebook novo",
    amount: "120.00",
    purchaseDate: "2026-09-05",
    period: "2026-10",
    dueDate: "2026-10-10",
    currentInstallment: 2,
  });

  assert.deepEqual(preserveExternalExpenseInstallmentBoundary(current, next), {
    ...next,
    purchaseDate: current.purchaseDate,
    period: current.period,
    dueDate: current.dueDate,
    currentInstallment: 3,
  });
});

test("a snapshot that advances or is not an installment series is taken as is", () => {
  const current = snapshot();
  for (const next of [
    snapshot({ currentInstallment: 4, period: "2026-12" }),
    snapshot({ currentInstallment: 3, name: "Outro" }),
    snapshot({ condition: "single", currentInstallment: null, installmentCount: null }),
  ]) {
    assert.equal(preserveExternalExpenseInstallmentBoundary(current, next), next);
  }

  const single = snapshot({ condition: "single", currentInstallment: null });
  const next = snapshot({ currentInstallment: 1 });
  assert.equal(preserveExternalExpenseInstallmentBoundary(single, next), next);
});

test("only assignment keys added after the change are selected", () => {
  assert.deepEqual(
    [...selectNewExternalExpenseAssignmentKeys(new Set(["a", "b"]), new Set(["b", "c", "d"]))],
    ["c", "d"],
  );
  assert.equal(selectNewExternalExpenseAssignmentKeys(new Set(["a"]), new Set()).size, 0);
});

test("an external series tracked from the first installment totals the tracked amounts", () => {
  assert.equal(
    calculateExternalInstallmentTotal({
      originalAmount: 300,
      totalInstallments: 3,
      trackedFromInstallment: 1,
      trackedAmounts: ["-0.10", 0.2],
    }),
    0.3,
  );
});

test("an external series tracked later adds the untracked share of the original amount", () => {
  assert.equal(
    calculateExternalInstallmentTotal({
      originalAmount: "-100.03",
      totalInstallments: 4,
      trackedFromInstallment: 3,
      trackedAmounts: [25, 25],
    }),
    100.02,
  );
});

test("an external series rejects amounts that are not numbers", () => {
  assert.throws(
    () =>
      calculateExternalInstallmentTotal({
        originalAmount: "abc",
        totalInstallments: 4,
        trackedFromInstallment: 3,
        trackedAmounts: [25],
      }),
    { name: "RangeError", message: "invalid_external_expense_amount" },
  );
});

test("an external allocation total follows the installment allocation rule", () => {
  assert.equal(
    calculateExternalInstallmentAllocationTotal({
      originalTransactionAmount: "-100.03",
      totalInstallments: 4,
      trackedFromInstallment: 3,
      trackedTransactionAmounts: [25, 25],
      trackedAllocationAmounts: [10, 10],
    }),
    40.01,
  );
});
