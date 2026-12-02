import assert from "node:assert/strict";
import test from "node:test";
import {
  addMonthsToDate,
  type DebtEntry,
  DebtError,
  getDebtAgreementInstallments,
  getDebtPaymentName,
  getDebtPaymentOrigin,
  planDebtAgreement,
  planDebtAgreementInstallmentsUpdate,
  planDebtBalanceUpdate,
  planDebtInstallmentPayment,
  planDebtOpening,
  planDebtPayment,
  planDebtUndo,
  previewDebtAgreementInstallments,
  redistributePendingDebtInstallments,
  summarizeDebt,
  summarizeDebtAgreementSchedule,
} from "./debts";
import { settlesCountedSpending } from "./transactions";

const today = "2026-11-27";

function rejects(code: string, run: () => unknown) {
  assert.throws(run, (error: unknown) => error instanceof DebtError && error.code === code);
}

test("a new debt keeps its original amount and records the current balance as an update", () => {
  assert.deepEqual(
    planDebtOpening({
      originalAmount: 800,
      originalDueDate: "2024-03-10",
      currentBalance: 1350,
      today,
    }),
    {
      originalAmount: 800,
      initialUpdate: {
        kind: "balanceUpdate",
        amountCents: 55_000,
        date: today,
        installmentNumber: null,
      },
    },
  );
  assert.equal(
    planDebtOpening({ originalAmount: 800, originalDueDate: "2024-03-10", today }).initialUpdate,
    null,
  );
  rejects("debt_invalid_amount", () =>
    planDebtOpening({ originalAmount: 0, originalDueDate: "2024-03-10", today }),
  );
  rejects("debt_date_future", () =>
    planDebtOpening({ originalAmount: 10, originalDueDate: "2026-11-28", today }),
  );
});

test("the summary separates what it was, what it became and what was paid", () => {
  const entries: DebtEntry[] = [
    { kind: "balanceUpdate", amountCents: 55_000, date: today, installmentNumber: null },
    { kind: "payment", amountCents: -30_000, date: today, installmentNumber: null },
  ];
  const summary = summarizeDebt({
    originalAmount: 800,
    originalDueDate: "2026-11-17",
    entries,
    agreement: null,
    today,
  });
  assert.deepEqual(
    [
      summary.status,
      summary.balance,
      summary.accruedAmount,
      summary.paidAmount,
      summary.daysOverdue,
    ],
    ["open", 1050, 550, 300, 10],
  );
});

test("balance updates and payments respect the balance and the calendar", () => {
  const state = { originalAmount: 800, entries: [] as DebtEntry[], hasAgreement: false };
  assert.equal(
    planDebtBalanceUpdate(state, { balance: 900, date: today, today }).amountCents,
    10_000,
  );
  assert.equal(
    planDebtBalanceUpdate(state, { balance: 700, date: today, today }).amountCents,
    -10_000,
  );
  rejects("debt_balance_unchanged", () =>
    planDebtBalanceUpdate(state, { balance: 800, date: today, today }),
  );
  rejects("debt_date_future", () =>
    planDebtPayment(state, { amount: 10, date: "2026-11-28", today }),
  );
  rejects("debt_payment_exceeds_balance", () =>
    planDebtPayment(state, { amount: 800.01, date: today, today }),
  );
  assert.equal(planDebtPayment(state, { amount: 800, date: today, today }).amountCents, -80_000);
  const paid = {
    ...state,
    entries: [{ kind: "payment", amountCents: -80_000, date: today, installmentNumber: null }],
  } satisfies typeof state;
  rejects("debt_already_paid", () => planDebtPayment(paid, { amount: 1, date: today, today }));
  assert.equal(
    summarizeDebt({
      originalAmount: 800,
      originalDueDate: "2026-01-01",
      entries: paid.entries,
      agreement: null,
      today,
    }).status,
    "paid",
  );
});

test("an agreement turns the balance into installments split in cents", () => {
  const state = { originalAmount: 1050, entries: [] as DebtEntry[], hasAgreement: false };
  const plan = planDebtAgreement(state, {
    totalAmount: 1000,
    installmentCount: 3,
    firstDueDate: "2027-01-31",
    today,
  });
  assert.equal(plan.entry?.amountCents, -5_000, "a discount lowers the balance");
  const installments = getDebtAgreementInstallments(plan.terms);
  assert.deepEqual(
    installments.map((item) => [item.amount, item.dueDate]),
    [
      [333.34, "2027-01-31"],
      [333.33, "2027-02-28"],
      [333.33, "2027-03-31"],
    ],
  );
  rejects("debt_invalid_agreement", () =>
    planDebtAgreement(state, { totalAmount: 100, installmentCount: 0, firstDueDate: today, today }),
  );
  rejects("debt_has_agreement", () =>
    planDebtPayment({ ...state, hasAgreement: true }, { amount: 10, date: today, today }),
  );
  rejects("debt_has_agreement", () =>
    planDebtBalanceUpdate({ ...state, hasAgreement: true }, { balance: 1, date: today, today }),
  );
});

test("installments are paid once each and the last one settles the debt", () => {
  const terms = { totalAmount: 1000, installmentCount: 3, firstDueDate: "2026-10-31" };
  const entries: DebtEntry[] = [
    { kind: "agreement", amountCents: -5_000, date: "2026-10-01", installmentNumber: null },
  ];
  const state = { originalAmount: 1050, entries, hasAgreement: true, agreement: terms };
  const first = planDebtInstallmentPayment(state, { installmentNumber: 1, date: today, today });
  assert.deepEqual([first.amountCents, first.installmentNumber], [-33_334, 1]);
  const afterFirst = { ...state, entries: [...entries, first] };
  rejects("debt_installment_already_paid", () =>
    planDebtInstallmentPayment(afterFirst, { installmentNumber: 1, date: today, today }),
  );
  rejects("debt_installment_not_found", () =>
    planDebtInstallmentPayment(afterFirst, { installmentNumber: 4, date: today, today }),
  );
  const summary = summarizeDebt({
    originalAmount: 1050,
    originalDueDate: "2026-01-01",
    entries: afterFirst.entries,
    agreement: terms,
    today,
  });
  assert.deepEqual(
    [summary.status, summary.balance, summary.nextInstallment?.number, summary.daysOverdue],
    ["renegotiated", 666.66, 2, 0],
  );
  assert.equal(summary.overdueInstallmentCount, 0, "the second installment is due on 30/11");
  const allPaid = [...afterFirst.entries];
  for (const installmentNumber of [2, 3])
    allPaid.push(
      planDebtInstallmentPayment(
        { ...state, entries: allPaid },
        { installmentNumber, date: today, today },
      ),
    );
  assert.equal(
    summarizeDebt({
      originalAmount: 1050,
      originalDueDate: "2026-01-01",
      entries: allPaid,
      agreement: terms,
      today,
    }).status,
    "paid",
  );
});

test("entries are undone newest first, and an agreement only before any installment", () => {
  const update: DebtEntry = {
    kind: "balanceUpdate",
    amountCents: 100,
    date: today,
    installmentNumber: null,
  };
  const agreement: DebtEntry = {
    kind: "agreement",
    amountCents: -100,
    date: today,
    installmentNumber: null,
  };
  const installment: DebtEntry = {
    kind: "payment",
    amountCents: -50,
    date: today,
    installmentNumber: 1,
  };
  assert.deepEqual(planDebtUndo([update], false), { entry: update, endsAgreement: false });
  assert.deepEqual(planDebtUndo([update, agreement], true), {
    entry: agreement,
    endsAgreement: true,
  });
  assert.deepEqual(planDebtUndo([update], true), { entry: null, endsAgreement: true });
  assert.deepEqual(planDebtUndo([update, agreement, installment], true), {
    entry: installment,
    endsAgreement: false,
  });
  rejects("debt_nothing_to_undo", () => planDebtUndo([], false));
});

test("payments of a debt already recorded as an expense are not counted again", () => {
  assert.equal(getDebtPaymentOrigin(true), "recordedDebtPayment");
  assert.equal(getDebtPaymentOrigin(false), "debtPayment");
  assert.equal(settlesCountedSpending("recordedDebtPayment"), true);
  assert.equal(settlesCountedSpending("debtPayment"), false);
  assert.equal(getDebtPaymentName("Loja"), "Pagamento de dívida · Loja");
  assert.equal(getDebtPaymentName("Loja", { number: 2, count: 6 }), "Parcela 2/6 · Loja");
  assert.equal(
    getDebtPaymentName("Loja", { number: 0, count: 2, isDownPayment: true }),
    "Entrada · Loja",
  );
  assert.equal(getDebtPaymentName("x".repeat(200)).length, 160);
});

test("months keep the day or the last day of a shorter month", () => {
  assert.equal(addMonthsToDate("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonthsToDate("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonthsToDate("2026-12-15", 1), "2027-01-15");
});

test("an agreement preview needs at least one cent per installment", () => {
  assert.deepEqual(
    previewDebtAgreementInstallments({
      totalAmount: 100,
      installmentCount: 3,
      firstDueDate: "2025-01-31",
    })?.map((item) => [item.amount, item.dueDate]),
    [
      [33.34, "2025-01-31"],
      [33.33, "2025-02-28"],
      [33.33, "2025-03-31"],
    ],
  );
  assert.equal(
    previewDebtAgreementInstallments({
      totalAmount: 0.02,
      installmentCount: 3,
      firstDueDate: "2025-01-01",
    }),
    null,
  );
  assert.equal(
    previewDebtAgreementInstallments({
      totalAmount: 100,
      installmentCount: 0,
      firstDueDate: "2025-01-01",
    }),
    null,
  );
});

test("an agreement supports a separate down payment, optional down payment due date, and remainder cent splitting", () => {
  const state = { originalAmount: 6000, entries: [] as DebtEntry[], hasAgreement: false };
  const plan = planDebtAgreement(state, {
    totalAmount: 5267.33,
    installmentCount: 2,
    firstDueDate: "2027-01-31",
    downPaymentAmount: 1787.83,
    downPaymentDueDate: "2026-12-05",
    today,
  });
  assert.deepEqual(
    plan.terms.installments.map((item) => [item.number, item.amount, item.dueDate]),
    [
      [0, 1787.83, "2026-12-05"],
      [1, 1739.75, "2027-01-31"],
      [2, 1739.75, "2027-02-28"],
    ],
  );
  assert.equal(plan.terms.firstDueDate, "2027-01-31");
  assert.deepEqual(
    getDebtAgreementInstallments(plan.terms).map((item) => [item.number, item.isDownPayment]),
    [
      [0, true],
      [1, false],
      [2, false],
    ],
  );

  // Down payment + 1 regular installment is valid (2 payments total).
  const downPlusOne = planDebtAgreement(state, {
    totalAmount: 1000,
    installmentCount: 1,
    firstDueDate: "2027-01-05",
    downPaymentAmount: 400,
    today,
  });
  assert.deepEqual(
    downPlusOne.terms.installments.map((item) => [item.number, item.amount, item.dueDate]),
    [
      [0, 400, "2027-01-05"],
      [1, 600, "2027-01-05"],
    ],
  );

  // Odd remainder cents after down payment go to the earliest regular installments.
  const indivisiblePlan = planDebtAgreement(state, {
    totalAmount: 1000,
    installmentCount: 3,
    firstDueDate: "2026-12-05",
    downPaymentAmount: 100.01,
    today,
  });
  assert.deepEqual(
    indivisiblePlan.terms.installments.map((item) => [item.number, item.amount]),
    [
      [0, 100.01],
      [1, 300],
      [2, 300],
      [3, 299.99],
    ],
  );

  // Invalid down payment scenarios are rejected.
  rejects("debt_invalid_down_payment", () =>
    planDebtAgreement(state, {
      totalAmount: 100,
      installmentCount: 2,
      firstDueDate: "2026-12-05",
      downPaymentAmount: 99.99,
      today,
    }),
  );
  rejects("debt_invalid_down_payment", () =>
    planDebtAgreement(state, {
      totalAmount: 100,
      installmentCount: 2,
      firstDueDate: "2026-12-10",
      downPaymentAmount: 20,
      downPaymentDueDate: "2026-12-11",
      today,
    }),
  );
  rejects("debt_invalid_down_payment", () =>
    planDebtAgreement(state, {
      totalAmount: 100,
      installmentCount: 2,
      firstDueDate: "2026-12-10",
      downPaymentDueDate: "2026-12-05",
      today,
    }),
  );
});

test("an agreement accepts a custom schedule with or without down payment and enforces its exact sum", () => {
  const state = { originalAmount: 5000, entries: [] as DebtEntry[], hasAgreement: false };
  const custom = planDebtAgreement(state, {
    totalAmount: 5267.33,
    installmentCount: 2,
    firstDueDate: "2027-01-12",
    installments: [
      { number: 0, amount: 1787.83, dueDate: "2026-12-05" },
      { number: 1, amount: 2000, dueDate: "2027-01-12" },
      { number: 2, amount: 1479.5, dueDate: "2027-02-20" },
    ],
    today,
  });
  assert.deepEqual(
    custom.terms.installments.map((item) => [item.number, item.amount, item.dueDate]),
    [
      [0, 1787.83, "2026-12-05"],
      [1, 2000, "2027-01-12"],
      [2, 1479.5, "2027-02-20"],
    ],
  );
  rejects("debt_agreement_total_mismatch", () =>
    planDebtAgreement(state, {
      totalAmount: 5267.33,
      installmentCount: 2,
      firstDueDate: "2027-01-12",
      installments: [
        { number: 0, amount: 1787.83, dueDate: "2026-12-05" },
        { number: 1, amount: 2000, dueDate: "2027-01-12" },
        { number: 2, amount: 1479.49, dueDate: "2027-02-20" },
      ],
      today,
    }),
  );
});

test("pending installments can be edited while paid down payment stays locked and total stays exact", () => {
  const initialPlan = planDebtAgreement(
    { originalAmount: 5500, entries: [], hasAgreement: false },
    {
      totalAmount: 5267.33,
      installmentCount: 2,
      firstDueDate: "2027-01-05",
      downPaymentAmount: 1787.83,
      downPaymentDueDate: "2026-12-05",
      today,
    },
  );
  const agreementEntries: DebtEntry[] = initialPlan.entry ? [initialPlan.entry] : [];
  const downPayment = planDebtInstallmentPayment(
    {
      originalAmount: 5500,
      entries: agreementEntries,
      hasAgreement: true,
      agreement: initialPlan.terms,
    },
    { installmentNumber: 0, date: today, today },
  );
  const stateAfterDownPayment = {
    originalAmount: 5500,
    entries: [...agreementEntries, downPayment],
    hasAgreement: true,
    agreement: initialPlan.terms,
  };

  // Unpaid installments 1 and 2 can be rebalanced and rescheduled, including submitting unchanged down payment #0.
  const updated = planDebtAgreementInstallmentsUpdate(stateAfterDownPayment, {
    installments: [
      { number: 0, amount: 1787.83, dueDate: "2026-12-05" },
      { number: 1, amount: 2000, dueDate: "2027-02-15" },
      { number: 2, amount: 1479.5, dueDate: "2027-01-15" },
    ],
  });
  assert.deepEqual(
    updated.installments.map((item) => [item.number, item.amount, item.dueDate]),
    [
      [0, 1787.83, "2026-12-05"],
      [1, 2000, "2027-02-15"],
      [2, 1479.5, "2027-01-15"],
    ],
  );

  // Earliest unpaid due date wins as nextInstallment when dates are moved out of order.
  const updatedAgreement = { ...initialPlan.terms, installments: updated.installments };
  const summary = summarizeDebt({
    originalAmount: 5500,
    originalDueDate: "2026-01-01",
    entries: stateAfterDownPayment.entries,
    agreement: updatedAgreement,
    today,
  });
  assert.equal(summary.balance, 3479.5);
  assert.equal(summary.nextInstallment?.number, 2);
  assert.equal(summary.nextInstallment?.amount, 1479.5);

  // Paying the edited installments settles the debt to zero cleanly.
  const firstInstallmentPayment = planDebtInstallmentPayment(
    { ...stateAfterDownPayment, agreement: updatedAgreement },
    { installmentNumber: 1, date: today, today },
  );
  const secondInstallmentPayment = planDebtInstallmentPayment(
    {
      ...stateAfterDownPayment,
      entries: [...stateAfterDownPayment.entries, firstInstallmentPayment],
      agreement: updatedAgreement,
    },
    { installmentNumber: 2, date: today, today },
  );
  const settledSummary = summarizeDebt({
    originalAmount: 5500,
    originalDueDate: "2026-01-01",
    entries: [...stateAfterDownPayment.entries, firstInstallmentPayment, secondInstallmentPayment],
    agreement: updatedAgreement,
    today,
  });
  assert.deepEqual([settledSummary.status, settledSummary.balance], ["paid", 0]);

  // Rejects modifying paid down payment, mismatching sum, duplicates, and unknown numbers.
  rejects("debt_installment_already_paid", () =>
    planDebtAgreementInstallmentsUpdate(stateAfterDownPayment, {
      installments: [{ number: 0, amount: 1787.83, dueDate: "2026-12-06" }],
    }),
  );
  rejects("debt_agreement_total_mismatch", () =>
    planDebtAgreementInstallmentsUpdate(stateAfterDownPayment, {
      installments: [{ number: 1, amount: 2000, dueDate: "2027-01-05" }],
    }),
  );
  rejects("debt_installment_not_found", () =>
    planDebtAgreementInstallmentsUpdate(stateAfterDownPayment, {
      installments: [{ number: 3, amount: 100, dueDate: "2027-03-05" }],
    }),
  );
  rejects("debt_invalid_agreement", () =>
    planDebtAgreementInstallmentsUpdate(stateAfterDownPayment, {
      installments: [
        { number: 1, amount: 1739.75, dueDate: "2027-01-05" },
        { number: 1, amount: 1739.75, dueDate: "2027-01-05" },
      ],
    }),
  );
});

test("redistributePendingDebtInstallments splits the difference across unlocked installments", () => {
  const schedule = [
    { number: 1, amount: 1787.83, dueDate: "2026-12-05" },
    { number: 2, amount: 1739.75, dueDate: "2027-01-05" },
    { number: 3, amount: 1739.75, dueDate: "2027-02-05" },
    { number: 4, amount: 1739.75, dueDate: "2027-03-05" },
  ];
  const redistributed = redistributePendingDebtInstallments(
    schedule.map((item) => (item.number === 2 ? { ...item, amount: 2000 } : item)),
    7007.08,
    new Set([1, 2]),
  );
  assert.deepEqual(
    redistributed?.map((item) => item.amount),
    [1787.83, 2000, 1609.63, 1609.62],
  );
  assert.equal(redistributePendingDebtInstallments(schedule, 7007.08, new Set([1, 2, 3, 4])), null);
  assert.equal(
    redistributePendingDebtInstallments(
      [
        { number: 1, amount: 100, dueDate: "2026-12-05" },
        { number: 2, amount: 10, dueDate: "2027-01-05" },
      ],
      100,
      new Set([1]),
    ),
    null,
  );
  assert.deepEqual(
    summarizeDebtAgreementSchedule(
      [{ amount: 1787.83 }, { amount: 1739.75 }, { amount: 1739.75 }],
      5267.33,
    ),
    { totalAmount: 5267.33, differenceAmount: 0, matchesTarget: true },
  );
  assert.deepEqual(
    summarizeDebtAgreementSchedule(
      [{ amount: 1787.83 }, { amount: 2000 }, { amount: 1739.75 }],
      5267.33,
    ),
    { totalAmount: 5527.58, differenceAmount: 260.25, matchesTarget: false },
  );
});
