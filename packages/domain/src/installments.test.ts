import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateDashboardInstallmentExpenses,
  calculateInstallmentAllocationTotal,
  calculateInstallmentAnticipation,
  calculateInstallmentAnticipationUndo,
  calculateInstallmentGroups,
  calculateInstallmentQuote,
  calculateInstallmentsReport,
  type InstallmentReportRow,
  InstallmentSimulationError,
  installmentOutlookMonthCount,
  isInstallmentEligibleForPayoff,
  isInstallmentPaid,
  moneyToCents,
  resolveInstallmentAnticipationOffer,
  simulateInstallmentPayoff,
  simulateInstallmentPurchase,
} from "./installments";
import { addMonthsToPeriod } from "./transactions";

function row(
  seriesId: string,
  currentInstallment: number,
  period: string,
  overrides: Partial<InstallmentReportRow> = {},
): InstallmentReportRow {
  return {
    id: `${seriesId}-${currentInstallment}`,
    seriesId,
    name: "Notebook",
    note: null,
    amount: 100,
    purchaseDate: "2026-10-05",
    period,
    dueDate: `${period}-10`,
    currentInstallment,
    paymentMethod: "pix",
    isSettled: false,
    invoicePaymentStatus: null,
    totalInstallments: 3,
    trackedFromInstallment: 1,
    originalAmount: 300,
    personId: "admin",
    personName: "Admin",
    personAvatarUrl: null,
    categoryId: null,
    categoryName: null,
    categoryIcon: null,
    cardId: null,
    cardName: null,
    cardLogo: null,
    cardDueDay: null,
    accountId: null,
    accountName: null,
    accountLogo: null,
    ...overrides,
  };
}

/** A three-month series starting in `firstPeriod`, with the first `paidCount` installments paid. */
function series(
  seriesId: string,
  firstPeriod: string,
  paidCount: number,
  overrides: Partial<InstallmentReportRow> = {},
) {
  const total = overrides.totalInstallments ?? 3;
  return Array.from({ length: total }, (_, index) =>
    row(seriesId, index + 1, addMonthsToPeriod(firstPeriod, index), {
      isSettled: index < paidCount,
      ...overrides,
    }),
  );
}

function rejectsWith(code: string) {
  return (error: unknown) => error instanceof InstallmentSimulationError && error.code === code;
}

test("an installment group counts paid, pending and overdue installments in the reference month", () => {
  const [group] = calculateInstallmentGroups(series("s1", "2026-10", 1), "2026-12");

  assert.equal(group?.status, "open");
  assert.equal(group?.paidInstallmentCount, 1);
  assert.equal(group?.pendingInstallmentCount, 2);
  assert.equal(group?.overdueInstallmentCount, 1);
  assert.equal(group?.paidAmount, 100);
  assert.equal(group?.pendingAmount, 200);
  assert.equal(group?.trackedAmount, 300);
  assert.equal(group?.progressPercentage, 33.33);
  assert.equal(group?.nextPeriod, "2026-11");
  assert.equal(group?.nextDueDate, "2026-11-10");
  assert.equal(group?.endPeriod, "2026-12");
  assert.deepEqual(
    group?.installments.map((item) => [item.installmentNumber, item.isDueInReferencePeriod]),
    [
      [1, false],
      [2, false],
      [3, true],
    ],
  );
});

test("a group with every installment paid is completed", () => {
  const [group] = calculateInstallmentGroups(series("s1", "2026-10", 3), "2026-11");

  assert.equal(group?.status, "completed");
  assert.equal(group?.progressPercentage, 100);
  assert.equal(group?.nextPeriod, null);
  assert.equal(group?.nextDueDate, null);
});

test("a credit card installment is paid by its invoice and is due on the card's due day", () => {
  const rows = [
    row("card", 1, "2027-01", {
      paymentMethod: "credit_card",
      cardDueDay: 31,
      invoicePaymentStatus: "paid",
      isSettled: false,
      totalInstallments: 2,
    }),
    row("card", 2, "2027-02", {
      paymentMethod: "credit_card",
      cardDueDay: 31,
      invoicePaymentStatus: "pending",
      isSettled: true,
      totalInstallments: 2,
    }),
  ];
  const [group] = calculateInstallmentGroups(rows, "2027-02");

  assert.deepEqual(
    group?.installments.map((item) => [item.status, item.dueDate]),
    [
      ["paid", "2027-01-31"],
      ["pending", "2027-02-28"],
    ],
  );
});

test("a credit card installment without a card due day has no due date", () => {
  const [group] = calculateInstallmentGroups(
    [row("card", 1, "2027-01", { paymentMethod: "credit_card", totalInstallments: 1 })],
    "2027-01",
  );

  assert.equal(group?.installments[0]?.dueDate, null);
});

test("a series tracked from a later installment counts the earlier ones as untracked", () => {
  const rows = [3, 4, 5].map((number) =>
    row("late", number, addMonthsToPeriod("2026-11", number - 3), {
      totalInstallments: 5,
      trackedFromInstallment: 3,
    }),
  );
  const [group] = calculateInstallmentGroups(rows, "2026-11");

  assert.equal(group?.trackedInstallmentCount, 3);
  assert.equal(group?.untrackedInstallmentCount, 2);
  assert.equal(group?.missingInstallmentCount, 0);
  assert.equal(group?.status, "open");
  assert.equal(group?.endPeriod, "2027-01");
});

test("a series missing tracked installments is incomplete", () => {
  const [group] = calculateInstallmentGroups(
    [row("gap", 1, "2026-11"), row("gap", 3, "2027-01")],
    "2026-11",
  );

  assert.equal(group?.scheduledInstallmentCount, 2);
  assert.equal(group?.missingInstallmentCount, 1);
  assert.equal(group?.status, "incomplete");
  assert.equal(group?.endPeriod, "2027-01");
  assert.equal(group?.originalEndPeriod, null);

  const [missingTail] = calculateInstallmentGroups(
    [row("tail", 1, "2026-11", { totalInstallments: 4 })],
    "2026-11",
  );
  assert.equal(missingTail?.endPeriod, "2027-02");
  assert.equal(missingTail?.originalEndPeriod, null);
});

test("anticipating the final installment updates endPeriod and records originalEndPeriod", () => {
  const completedRows = [
    row("dell", 1, "2026-10", {
      paymentMethod: "credit_card",
      invoicePaymentStatus: "paid",
      totalInstallments: 3,
    }),
    row("dell", 2, "2026-11", {
      paymentMethod: "credit_card",
      invoicePaymentStatus: "paid",
      totalInstallments: 3,
    }),
    row("dell", 3, "2026-11", {
      originalPeriod: "2026-12",
      paymentMethod: "credit_card",
      invoicePaymentStatus: "paid",
      totalInstallments: 3,
    }),
  ];
  const [completedGroup] = calculateInstallmentGroups(completedRows, "2026-11");

  assert.equal(completedGroup?.status, "completed");
  assert.equal(completedGroup?.endPeriod, "2026-11");
  assert.equal(completedGroup?.originalEndPeriod, "2026-12");
  assert.deepEqual(
    completedGroup?.installments.map((item) => [
      item.installmentNumber,
      item.period,
      item.originalPeriod,
    ]),
    [
      [1, "2026-10", null],
      [2, "2026-11", null],
      [3, "2026-11", "2026-12"],
    ],
  );

  const openReport = calculateInstallmentsReport(
    completedRows.map((item) => ({ ...item, invoicePaymentStatus: "pending" })),
    { referencePeriod: "2026-11" },
  );
  assert.equal(openReport.groups[0]?.endPeriod, "2026-11");
  assert.equal(openReport.groups[0]?.originalEndPeriod, "2026-12");
  assert.equal(openReport.summary.lastInstallmentPeriod, "2026-11");
});

test("anticipating a middle installment keeps originalEndPeriod null when the last month is unchanged", () => {
  const rows = [
    row("mid", 1, "2026-10", { totalInstallments: 3 }),
    row("mid", 2, "2026-10", { originalPeriod: "2026-11", totalInstallments: 3 }),
    row("mid", 3, "2026-12", { totalInstallments: 3 }),
  ];
  const [group] = calculateInstallmentGroups(rows, "2026-10");

  assert.equal(group?.endPeriod, "2026-12");
  assert.equal(group?.originalEndPeriod, null);
  assert.equal(group?.installments[1]?.originalPeriod, "2026-11");
});

test("duplicated and out-of-range installment numbers are left out of the group", () => {
  const [group] = calculateInstallmentGroups(
    [
      row("dup", 1, "2026-11", { id: "a" }),
      row("dup", 1, "2026-11", { id: "b" }),
      row("dup", 2, "2026-12"),
      row("dup", 3, "2027-01"),
      row("dup", 4, "2027-02"),
    ],
    "2026-11",
  );

  assert.deepEqual(
    group?.installments.map((item) => item.id),
    ["a", "dup-2", "dup-3"],
  );
  assert.equal(group?.trackedAmount, 300);
});

test("groups list pending purchases by next month, then incomplete, then completed ones", () => {
  const groups = calculateInstallmentGroups(
    [
      ...series("done", "2026-08", 3, { name: "A concluída" }),
      row("gap", 1, "2026-11", { name: "B incompleta", isSettled: true }),
      ...series("later", "2026-12", 0, { name: "C depois" }),
      ...series("sooner", "2026-11", 0, { name: "D antes" }),
    ],
    "2026-11",
  );

  assert.deepEqual(
    groups.map((group) => group.seriesId),
    ["sooner", "later", "gap", "done"],
  );
});

test("the report hides purchases finished before the reference month and filters by search", () => {
  const rows = [
    ...series("old", "2026-07", 3, { name: "Geladeira" }),
    ...series("ending", "2026-09", 3, { name: "Fogão" }),
    ...series("open", "2026-11", 0, { name: "Sofá", cardName: "Nubank" }),
  ];

  const report = calculateInstallmentsReport(rows, { referencePeriod: "2026-11" });
  assert.deepEqual(report.groups.map((group) => group.seriesId).sort(), ["ending", "open"]);

  const searched = calculateInstallmentsReport(rows, { referencePeriod: "2026-11", q: " NUBANK " });
  assert.deepEqual(
    searched.groups.map((group) => group.seriesId),
    ["open"],
  );
  assert.equal(searched.summary.openSeriesCount, 1, "search never changes the summary");
});

test("the report summary splits pending amounts into overdue and due in the month", () => {
  const report = calculateInstallmentsReport(
    [
      ...series("overdue", "2026-09", 1),
      ...series("future", "2027-01", 0, { amount: 50, totalInstallments: 4 }),
      ...series("done", "2026-01", 3),
    ],
    { referencePeriod: "2026-11" },
  );

  assert.deepEqual(report.summary, {
    openSeriesCount: 2,
    totalPendingAmount: 400,
    dueInPeriodAmount: 100,
    overdueAmount: 100,
    lastInstallmentPeriod: "2027-04",
    trackedAmount: 800,
    paidInstallmentCount: 4,
    pendingInstallmentCount: 6,
    trackedInstallmentCount: 10,
    untrackedInstallmentCount: 0,
    missingInstallmentCount: 0,
  });
});

test("the report outlook sums every installment of the next twelve months", () => {
  const report = calculateInstallmentsReport(
    [
      ...series("a", "2026-11", 1, { amount: "33.34" }),
      ...series("b", "2026-12", 0, { amount: 10.1, totalInstallments: 2 }),
    ],
    { referencePeriod: "2026-11" },
  );

  assert.equal(report.upcomingMonths.length, installmentOutlookMonthCount);
  assert.deepEqual(report.upcomingMonths.slice(0, 4), [
    { period: "2026-11", totalAmount: 33.34, activePurchaseCount: 1 },
    { period: "2026-12", totalAmount: 43.44, activePurchaseCount: 2 },
    { period: "2027-01", totalAmount: 43.44, activePurchaseCount: 2 },
    { period: "2027-02", totalAmount: 0, activePurchaseCount: 0 },
  ]);
  assert.equal(report.upcomingMonths.at(-1)?.period, "2027-10");
});

test("the dashboard shows the month's installment of each purchase, unpaid and closest to the end first", () => {
  const expenses = calculateDashboardInstallmentExpenses(
    [
      ...series("paid", "2026-11", 1, { name: "Paga" }),
      ...series("long", "2026-11", 0, { name: "Longa", totalInstallments: 6 }),
      ...series("short", "2026-10", 1, { name: "Curta" }),
      ...series("future", "2026-12", 0, { name: "Futura" }),
    ],
    "2026-11",
  );

  assert.deepEqual(
    expenses.map((item) => [item.seriesId, item.currentInstallment, item.isPaid]),
    [
      ["short", 2, false],
      ["long", 1, false],
      ["paid", 1, true],
    ],
  );
  assert.equal(expenses[0]?.progressPercentage, 66.67);
  assert.equal(expenses[0]?.pendingAmount, 200);
});

test("a purchase simulation splits the amount like a credit card series over the outlook", () => {
  const simulation = simulateInstallmentPurchase({
    amount: 100,
    installmentCount: 3,
    firstPeriod: "2026-12",
    outlookStartPeriod: "2026-11",
  });

  assert.equal(simulation.firstPeriod, "2026-12");
  assert.equal(simulation.endPeriod, "2027-02");
  assert.equal(
    simulation.installments.reduce((sum, item) => sum + moneyToCents(item.amount), 0),
    10000,
  );
  assert.deepEqual(
    simulation.installments.map((item) => [item.installmentNumber, item.period]),
    [
      [1, "2026-12"],
      [2, "2027-01"],
      [3, "2027-02"],
    ],
  );
  assert.equal(simulation.installmentAmount, simulation.installments[0]?.amount);
  assert.equal(simulation.upcomingMonths.length, installmentOutlookMonthCount);
  assert.equal(simulation.upcomingMonths[0]?.amount, 0);
  assert.equal(simulation.upcomingMonths[1]?.amount, simulation.installments[0]?.amount);
  assert.equal(simulation.upcomingMonths[4]?.amount, 0);
});

test("a purchase simulation cannot start on an invoice before the current month", () => {
  assert.throws(
    () =>
      simulateInstallmentPurchase({
        amount: 100,
        installmentCount: 3,
        firstPeriod: "2026-10",
        outlookStartPeriod: "2026-11",
      }),
    rejectsWith("installment_simulation_invoice_before_current_month"),
  );
});

test("a simulated purchase needs at least one cent per installment", () => {
  assert.throws(
    () =>
      simulateInstallmentPurchase({
        amount: 0.01,
        installmentCount: 2,
        firstPeriod: "2026-11",
        outlookStartPeriod: "2026-11",
      }),
    rejectsWith("installment_simulation_amount_too_small"),
  );
});

function payoffGroups() {
  return calculateInstallmentGroups(
    [
      ...series("phone", "2026-10", 1, { totalInstallments: 5 }),
      ...series("tv", "2026-11", 0, { amount: 50, totalInstallments: 2 }),
    ],
    "2026-11",
  );
}

test("a payoff releases the selected installments and charges them in the payoff month", () => {
  const simulation = simulateInstallmentPayoff({
    groups: payoffGroups(),
    installmentIds: ["phone-4", "phone-5"],
    discounts: [],
    payoffPeriod: "2026-11",
  });

  assert.equal(simulation.installmentCount, 2);
  assert.equal(simulation.totalAmount, 200);
  assert.equal(simulation.discountAmount, 0);
  assert.equal(simulation.payoffAmount, 200);
  assert.equal(simulation.nextMonthReliefAmount, 0);
  assert.deepEqual(simulation.lastInstallmentPeriod, { current: "2027-02", simulated: "2026-12" });
  assert.deepEqual(simulation.upcomingMonths.slice(0, 4), [
    { period: "2026-11", keptAmount: 150, releasedAmount: 0, payoffAmount: 200 },
    { period: "2026-12", keptAmount: 150, releasedAmount: 0, payoffAmount: 0 },
    { period: "2027-01", keptAmount: 0, releasedAmount: 100, payoffAmount: 0 },
    { period: "2027-02", keptAmount: 0, releasedAmount: 100, payoffAmount: 0 },
  ]);
  assert.deepEqual(simulation.series, [
    {
      seriesId: "phone",
      releasedInstallmentCount: 2,
      releasedAmount: 200,
      discountOutOfRange: false,
      discountAmount: 0,
      discountPercentage: 0,
      payoffAmount: 200,
      remainingInstallmentCount: 2,
      remainingAmount: 200,
      endPeriod: "2026-12",
    },
  ]);
});

test("a payoff of every pending installment ends the purchase in the payoff month", () => {
  const simulation = simulateInstallmentPayoff({
    groups: payoffGroups(),
    installmentIds: ["tv-2"],
    discounts: [],
    payoffPeriod: "2026-11",
  });

  assert.equal(simulation.nextMonthReliefAmount, 50);
  assert.equal(simulation.series[0]?.remainingInstallmentCount, 1);
  assert.equal(simulation.series[0]?.endPeriod, "2026-11");
});

test("payoff discounts accept an amount, a percentage or the final amount per purchase", () => {
  const simulation = simulateInstallmentPayoff({
    groups: payoffGroups(),
    installmentIds: ["phone-3", "phone-4", "phone-5", "tv-2"],
    discounts: [
      { seriesId: "phone", type: "payoffAmount", value: 270 },
      { seriesId: "tv", type: "percentage", value: 10 },
    ],
    payoffPeriod: "2026-11",
  });

  assert.deepEqual(
    simulation.series.map((item) => [item.seriesId, item.discountAmount, item.payoffAmount]),
    [
      ["phone", 30, 270],
      ["tv", 5, 45],
    ],
  );
  assert.equal(simulation.discountAmount, 35);
  assert.equal(simulation.payoffAmount, 315);
  assert.equal(simulation.discountPercentage, 10);
  assert.deepEqual(
    simulation.lastInstallmentPeriod,
    { current: "2027-02", simulated: "2026-11" },
    "only the current month's installments remain charged",
  );

  const byAmount = simulateInstallmentPayoff({
    groups: payoffGroups(),
    installmentIds: ["phone-5"],
    discounts: [{ seriesId: "phone", type: "amount", value: 12.5 }],
    payoffPeriod: "2026-11",
  });
  assert.equal(byAmount.series[0]?.discountPercentage, 12.5);
  assert.equal(byAmount.payoffAmount, 87.5);
});

test("an out-of-range payoff discount is flagged and left out instead of failing", () => {
  for (const discount of [
    { seriesId: "tv", type: "amount" as const, value: 150 },
    { seriesId: "tv", type: "payoffAmount" as const, value: 150 },
  ]) {
    const simulation = simulateInstallmentPayoff({
      groups: payoffGroups(),
      installmentIds: ["tv-2"],
      discounts: [discount],
      payoffPeriod: "2026-11",
    });
    assert.equal(simulation.series[0]?.discountOutOfRange, true);
    assert.equal(simulation.discountAmount, 0);
    assert.equal(simulation.payoffAmount, 50);
  }

  const capped = simulateInstallmentPayoff({
    groups: payoffGroups(),
    installmentIds: ["tv-2"],
    discounts: [{ seriesId: "tv", type: "percentage", value: 150 }],
    payoffPeriod: "2026-11",
  });
  assert.equal(capped.payoffAmount, 0, "a percentage is capped at 100%");
});

test("a payoff rejects paid, overdue, current-month, unknown or empty selections and stray discounts", () => {
  const groups = [
    ...payoffGroups(),
    ...calculateInstallmentGroups(
      series("overdue", "2026-10", 0, { totalInstallments: 3 }),
      "2026-11",
    ),
  ];
  assert.equal(
    isInstallmentEligibleForPayoff({ status: "paid", period: "2026-12" }, "2026-11"),
    false,
  );
  assert.equal(
    isInstallmentEligibleForPayoff({ status: "pending", period: "2026-10" }, "2026-11"),
    false,
  );
  assert.equal(
    isInstallmentEligibleForPayoff({ status: "pending", period: "2026-11" }, "2026-11"),
    false,
  );
  assert.equal(
    isInstallmentEligibleForPayoff({ status: "pending", period: "2026-12" }, "2026-11"),
    true,
  );

  const cases = [
    { installmentIds: [], discounts: [] },
    { installmentIds: ["phone-1"], discounts: [] },
    { installmentIds: ["overdue-1"], discounts: [] },
    { installmentIds: ["phone-2"], discounts: [] },
    { installmentIds: ["tv-1"], discounts: [] },
    { installmentIds: ["phone-5", "ghost"], discounts: [] },
    {
      installmentIds: ["phone-5"],
      discounts: [{ seriesId: "tv", type: "amount" as const, value: 1 }],
    },
    {
      installmentIds: ["phone-5"],
      discounts: [
        { seriesId: "phone", type: "amount" as const, value: 1 },
        { seriesId: "phone", type: "amount" as const, value: 2 },
      ],
    },
  ];

  for (const item of cases) {
    assert.throws(
      () => simulateInstallmentPayoff({ groups, payoffPeriod: "2026-11", ...item }),
      rejectsWith("installment_payoff_invalid_selection"),
    );
  }
});

test("an installment quote counts and totals the selected installments in cents", () => {
  assert.deepEqual(calculateInstallmentQuote([{ amount: "0.10" }, { amount: 0.2 }]), {
    installmentCount: 2,
    totalAmount: 0.3,
  });
  assert.deepEqual(calculateInstallmentQuote([]), { installmentCount: 0, totalAmount: 0 });
});

test("an allocation tracked from the first installment is the sum of the tracked allocations", () => {
  assert.equal(
    calculateInstallmentAllocationTotal({
      originalTransactionAmount: 300,
      totalInstallments: 3,
      trackedFromInstallment: 1,
      trackedTransactionAmounts: [],
      trackedAllocationAmounts: ["-10.10", 20.2],
    }),
    30.3,
  );
});

test("an allocation tracked from a later installment adds its share of the untracked ones", () => {
  assert.equal(
    calculateInstallmentAllocationTotal({
      originalTransactionAmount: "-100.03",
      totalInstallments: 4,
      trackedFromInstallment: 3,
      trackedTransactionAmounts: [25, 25],
      trackedAllocationAmounts: [10, 10],
    }),
    40.01,
  );
});

test("an allocation rejects tracked totals that are zero or not numbers", () => {
  const input = {
    originalTransactionAmount: 100,
    totalInstallments: 4,
    trackedFromInstallment: 3,
    trackedTransactionAmounts: [0, 0],
    trackedAllocationAmounts: [10],
  };

  assert.throws(() => calculateInstallmentAllocationTotal(input), {
    message: "invalid_installment_transaction_total",
  });
  assert.throws(
    () => calculateInstallmentAllocationTotal({ ...input, trackedAllocationAmounts: ["abc"] }),
    { message: "invalid_installment_amount" },
  );
});

test("an anticipation spreads the discount by what each person owes, splits included", () => {
  const result = calculateInstallmentAnticipation(
    [
      { amount: 50, personId: "ana" },
      {
        amount: 30,
        personId: "ana",
        splitShares: [
          { personId: "ana", amount: 10 },
          { personId: "bia", amount: 20 },
        ],
      },
    ],
    8,
  );

  assert.deepEqual(result, {
    installmentCount: 2,
    totalAmount: 80,
    discount: 8,
    finalAmount: 72,
    discountAllocations: [
      { personId: "ana", amount: 6 },
      { personId: "bia", amount: 2 },
    ],
  });
});

test("an anticipation gives the rounding remainder to the last person", () => {
  const result = calculateInstallmentAnticipation(
    [
      { amount: 10, personId: "ana" },
      { amount: 10, personId: "bia" },
      { amount: 10, personId: "caio" },
    ],
    1,
  );

  assert.deepEqual(
    result.discountAllocations.map((item) => item.amount),
    [0.33, 0.33, 0.34],
  );
});

test("an anticipation without discount allocates nothing and rejects invalid inputs", () => {
  assert.deepEqual(
    calculateInstallmentAnticipation([{ amount: 10, personId: "ana" }], 0).discountAllocations,
    [],
  );
  assert.throws(() => calculateInstallmentAnticipation([], 0), {
    message: "installments_required",
  });
  assert.throws(() => calculateInstallmentAnticipation([{ amount: 10, personId: "ana" }], 10.01), {
    message: "discount_exceeds_total",
  });
  assert.throws(
    () =>
      calculateInstallmentAnticipation([{ amount: 10, personId: "ana" }], { finalAmount: 10.01 }),
    { message: "discount_exceeds_total" },
  );
});

test("an anticipation offer derives discount in cents from the bank's final amount", () => {
  assert.deepEqual(
    resolveInstallmentAnticipationOffer({ totalAmount: 899.9, finalAmount: 850.15 }),
    {
      totalAmount: 899.9,
      discount: 49.75,
      finalAmount: 850.15,
      exceedsTotal: false,
    },
  );
  assert.deepEqual(resolveInstallmentAnticipationOffer({ totalAmount: 100, finalAmount: 120 }), {
    totalAmount: 100,
    discount: 0,
    finalAmount: 100,
    exceedsTotal: true,
  });

  const calculated = calculateInstallmentAnticipation(
    [
      { amount: 50, personId: "ana" },
      { amount: 50, personId: "bia" },
    ],
    { finalAmount: 89.99 },
  );
  assert.deepEqual(calculated, {
    installmentCount: 2,
    totalAmount: 100,
    discount: 10.01,
    finalAmount: 89.99,
    discountAllocations: [
      { personId: "ana", amount: 5 },
      { personId: "bia", amount: 5.01 },
    ],
  });
});

test("undoing part of an anticipation restores that share of the discount", () => {
  const items = [
    { id: "c", amount: 40, personId: "bia" },
    { id: "a", amount: 30, personId: "ana" },
    { id: "b", amount: 30, personId: "ana" },
  ];

  assert.deepEqual(calculateInstallmentAnticipationUndo(items, ["c"], 10), {
    restoredInstallmentCount: 1,
    remainingInstallmentCount: 2,
    restoredDiscount: 4,
    remainingDiscount: 6,
    remainingDiscountAllocations: [{ personId: "ana", amount: 6 }],
  });
  assert.deepEqual(calculateInstallmentAnticipationUndo(items, ["a", "b", "c"], 10), {
    restoredInstallmentCount: 3,
    remainingInstallmentCount: 0,
    restoredDiscount: 10,
    remainingDiscount: 0,
    remainingDiscountAllocations: [],
  });
});

test("undoing an anticipation rejects empty, duplicated or unknown selections", () => {
  const items = [
    { id: "a", amount: 30, personId: "ana" },
    { id: "b", amount: 30, personId: "ana" },
  ];

  assert.throws(() => calculateInstallmentAnticipationUndo(items, [], 1), {
    message: "installments_required",
  });
  assert.throws(() => calculateInstallmentAnticipationUndo(items, ["a", "a"], 1), {
    message: "installments_must_be_unique",
  });
  assert.throws(
    () =>
      calculateInstallmentAnticipationUndo(
        [...items, { id: "a", amount: 30, personId: "ana" }],
        ["a"],
        1,
      ),
    {
      message: "installments_must_be_unique",
    },
  );
  assert.throws(() => calculateInstallmentAnticipationUndo(items, ["ghost"], 1), {
    message: "invalid_installment_selection",
  });
  assert.throws(() => calculateInstallmentAnticipationUndo(items, ["a"], 60.01), {
    message: "discount_exceeds_total",
  });
});

test("an installment is paid by its invoice on credit card and by its settlement otherwise", () => {
  const base = { isSettled: true, invoicePaymentStatus: "pending" as const };

  assert.equal(isInstallmentPaid({ ...base, paymentMethod: "credit_card" }), false);
  assert.equal(
    isInstallmentPaid({ ...base, paymentMethod: "credit_card", invoicePaymentStatus: "paid" }),
    true,
  );
  assert.equal(isInstallmentPaid({ ...base, paymentMethod: "pix" }), true);
  assert.equal(isInstallmentPaid({ ...base, paymentMethod: "pix", isSettled: null }), false);
});

test("money is converted to absolute cents, rounding the third decimal half up", () => {
  assert.equal(moneyToCents("10.005"), 1001);
  assert.equal(moneyToCents("10.004"), 1000);
  assert.equal(moneyToCents(" -12.3 "), 1230);
  assert.equal(moneyToCents(0.1 + 0.2), 30);
  assert.equal(moneyToCents(-1e-7), 0);
  assert.equal(moneyToCents("abc"), 0);
});
