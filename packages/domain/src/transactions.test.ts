import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateInstallmentShares,
  allocateRefundByResponsibility,
  assertTransferWithinAvailableBalance,
  type BulkTransactionTarget,
  buildTrackedInstallmentSchedule,
  buildTransferPostings,
  calculateRecurrenceEndDate,
  calculateRefund,
  canApplyBulkTransactionAction,
  canAssignBulkCategory,
  deriveTransactionPeriod,
  deriveTransactionPostingDate,
  getPeriodEndDate,
  getTransferLeg,
  InstallmentAmountTooSmallError,
  InsufficientTransferBalanceError,
  isTransactionSelectionItemSelectable,
  isUpcomingTransaction,
  listInvoicePurchasePeriods,
  listRecurrenceDatesInPeriod,
  maximumRecurrenceOccurrenceCount,
  mergeTransferLegs,
  parseOfxStatement,
  previewInstallmentOptions,
  projectTransferOccurrenceLegs,
  rebalanceTwoAmountShares,
  rebalanceTwoPercentageShares,
  resolveEditedTransactionPeriod,
  selectRecurringRuleVersionsToUpdate,
  splitAmountEqually,
  splitAmountIntoInstallments,
  summarizeTransactionSelection,
  type TransactionSelectionItem,
  transferEditNeedsBalanceCheck,
  truncateTransactionName,
} from "./transactions";

test("transfers conserve cents between distinct source and destination accounts", () => {
  for (const amount of [0.01, 0.3, 10.01, 999_999_999.99]) {
    const postings = buildTransferPostings({
      sourceAccountId: "source",
      destinationAccountId: "destination",
      amount,
    });
    assert.deepEqual(postings, [
      { accountId: "source", amount: -amount, direction: "outgoing" },
      { accountId: "destination", amount, direction: "incoming" },
    ]);
    assert.equal(
      postings.reduce((total, posting) => total + Math.round(posting.amount * 100), 0),
      0,
    );
  }
});

test("transfers reject missing accounts, identical accounts and invalid amounts", () => {
  for (const [sourceAccountId, destinationAccountId] of [
    ["", "destination"],
    ["source", ""],
    ["same", "same"],
  ]) {
    assert.throws(() =>
      buildTransferPostings({ sourceAccountId, destinationAccountId, amount: 1 }),
    );
  }
  for (const amount of [0, -1, NaN, Infinity, -Infinity]) {
    assert.throws(
      () =>
        buildTransferPostings({
          sourceAccountId: "source",
          destinationAccountId: "destination",
          amount,
        }),
      RangeError,
    );
  }
});

test("transfer balance checks allow the exact balance and tolerate floating point representation", () => {
  for (const [amount, availableBalance] of [
    [10.01, 10.01],
    [0.3, 0.1 + 0.2],
    [0.01, 100],
  ]) {
    assert.doesNotThrow(() => assertTransferWithinAvailableBalance({ amount, availableBalance }));
  }
});

test("transfer balance checks reject overspending, negative balances and nonfinite values", () => {
  for (const [amount, availableBalance] of [
    [10.02, 10.01],
    [0.01, 0],
    [0.01, -1],
    [0, 100],
    [-1, 100],
    [NaN, 100],
    [Infinity, 100],
    [1, NaN],
    [1, Infinity],
  ]) {
    assert.throws(
      () => assertTransferWithinAvailableBalance({ amount, availableBalance }),
      InsufficientTransferBalanceError,
    );
  }
});

test("an account that allows a negative balance accepts any valid transfer amount", () => {
  for (const availableBalance of [0, -150, 10.01]) {
    assert.doesNotThrow(() =>
      assertTransferWithinAvailableBalance({
        amount: 150,
        availableBalance,
        allowsNegativeBalance: true,
      }),
    );
  }
  for (const amount of [0, -1, NaN, Infinity]) {
    assert.throws(
      () =>
        assertTransferWithinAvailableBalance({
          amount,
          availableBalance: 100,
          allowsNegativeBalance: true,
        }),
      InsufficientTransferBalanceError,
      "an invalid amount is refused even when the balance may go negative",
    );
  }
});

test("editing a settled transfer checks the balance only when it takes more or moves", () => {
  const previous = { accountId: "checking", amount: -150, isSettled: true };
  const check = (next: { accountId: string; amount: number }, before = previous) =>
    transferEditNeedsBalanceCheck({ previous: before, next });
  assert.equal(check({ accountId: "checking", amount: 150 }), false, "same amount, same account");
  assert.equal(check({ accountId: "checking", amount: 100 }), false, "a smaller amount");
  assert.equal(check({ accountId: "checking", amount: 150.01 }), true, "a larger amount");
  assert.equal(check({ accountId: "savings", amount: 150 }), true, "another source account");
  assert.equal(
    check({ accountId: "checking", amount: 150 }, { ...previous, isSettled: false }),
    true,
    "settling a pending transfer moves money for the first time",
  );
});

test("partial and final refunds consume the remaining original amount exactly", () => {
  assert.deepEqual(
    calculateRefund({
      originalAmount: "-10.01",
      previousRefunds: ["3.33", 3.33],
      refundAmount: 3.35,
    }),
    {
      originalAmount: 10.01,
      refundedAmount: 6.66,
      refundableAmount: 3.35,
      refundAmount: 3.35,
      remainingRefundableAmount: 0,
    },
  );
  assert.equal(
    calculateRefund({ originalAmount: -0.3, previousRefunds: [0.1], refundAmount: 0.2 })
      .remainingRefundableAmount,
    0,
  );
});

test("refunds reject empty, nonfinite, exhausted and excessive amounts", () => {
  for (const refundAmount of [0, NaN, Infinity, 10.02]) {
    assert.throws(
      () => calculateRefund({ originalAmount: -10.01, previousRefunds: [], refundAmount }),
      RangeError,
    );
  }
  assert.throws(
    () => calculateRefund({ originalAmount: 0, previousRefunds: [], refundAmount: 1 }),
    RangeError,
  );
  assert.throws(
    () => calculateRefund({ originalAmount: -10.01, previousRefunds: [10.01], refundAmount: 0.01 }),
    RangeError,
  );
});

test("refund allocations preserve responsibility and redistribute every remaining cent", () => {
  assert.deepEqual(
    allocateRefundByResponsibility(3.33, "admin", [
      { personId: "admin", amount: "-6.00" },
      { personId: "external", amount: "-4.01" },
    ]),
    [
      { personId: "admin", amount: 2 },
      { personId: "external", amount: 1.33 },
    ],
  );
  assert.deepEqual(
    allocateRefundByResponsibility(0.02, "admin", [
      { personId: "a", amount: 0.01 },
      { personId: "b", amount: 0.01 },
      { personId: "c", amount: 0.01 },
    ]),
    [
      { personId: "a", amount: 0.01 },
      { personId: "b", amount: 0.01 },
      { personId: "c", amount: 0 },
    ],
  );
  assert.deepEqual(
    allocateRefundByResponsibility(0.01, "admin", [
      { personId: "a", amount: 0.01 },
      { personId: "b", amount: 0.01 },
      { personId: "zero", amount: 0 },
    ]),
    [
      { personId: "a", amount: 0.01 },
      { personId: "b", amount: 0 },
    ],
  );
  for (const refundAmount of [0.01, 0.02, 3.33, 10.01]) {
    const allocations = allocateRefundByResponsibility(refundAmount, "admin", [
      { personId: "admin", amount: 6 },
      { personId: "external", amount: 4.01 },
    ]);
    assert.equal(
      allocations.reduce((total, share) => total + Math.round(share.amount * 100), 0),
      Math.round(refundAmount * 100),
    );
  }
});

test("refunds without splits belong to the primary person and empty responsibility is rejected", () => {
  assert.deepEqual(allocateRefundByResponsibility(10.01, "admin", []), [
    { personId: "admin", amount: 10.01 },
  ]);
  assert.throws(
    () => allocateRefundByResponsibility(1, "admin", [{ personId: "external", amount: 0 }]),
    RangeError,
  );
});

test("installment previews preserve cent redistribution across the supported counts", () => {
  const options = previewInstallmentOptions(3);
  assert.equal(options.length, 59);
  assert.deepEqual(options[0], { count: 2, minimumAmount: 1.5, maximumAmount: 1.5 });
  assert.deepEqual(
    options.find((option) => option.count === 7),
    {
      count: 7,
      minimumAmount: 0.42,
      maximumAmount: 0.43,
    },
  );
  assert.deepEqual(options.at(-1), { count: 60, minimumAmount: 0.05, maximumAmount: 0.05 });
  assert.deepEqual(previewInstallmentOptions(0.01)[0], {
    count: 2,
    minimumAmount: 0,
    maximumAmount: 0.01,
  });
});

test("metadata edits preserve installment periods while schedule and invoice edits recalculate", () => {
  const current = {
    condition: "installment" as const,
    paymentMethod: "pix" as const,
    purchaseDate: "2026-10-10",
    period: "2026-11",
    dueDate: null,
    cardId: null,
  };
  assert.equal(
    resolveEditedTransactionPeriod({ current, updated: current, derivedPeriod: "2026-10" }),
    "2026-11",
  );
  assert.equal(
    resolveEditedTransactionPeriod({
      current,
      updated: { ...current, purchaseDate: "2026-12-10" },
      derivedPeriod: "2026-12",
    }),
    "2026-12",
  );
  const card = { ...current, paymentMethod: "credit_card" as const, cardId: "card" };
  assert.equal(
    resolveEditedTransactionPeriod({
      current: card,
      updated: card,
      invoicePeriod: "2026-12",
      derivedPeriod: "2026-12",
    }),
    "2026-12",
  );
  assert.equal(
    resolveEditedTransactionPeriod({
      current: card,
      updated: card,
      invoicePeriod: null,
      derivedPeriod: "2026-10",
    }),
    "2026-10",
  );
});

test("posting date follows payment for settled boletos without moving their due period", () => {
  assert.equal(
    deriveTransactionPostingDate({
      paymentMethod: "boleto",
      purchaseDate: "2026-07-20",
      dueDate: "2026-09-10",
      boletoPaymentDate: "2026-08-28",
      isSettled: true,
    }),
    "2026-08-28",
  );
  assert.equal(
    deriveTransactionPostingDate({
      paymentMethod: "boleto",
      purchaseDate: "2026-07-20",
      dueDate: "2026-09-10",
      isSettled: false,
    }),
    null,
  );
});

test("period end uses the final UTC calendar day across month and year boundaries", () => {
  assert.equal(getPeriodEndDate("2026-02").toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(getPeriodEndDate("2024-02").toISOString(), "2024-02-29T00:00:00.000Z");
  assert.equal(getPeriodEndDate("2026-12").toISOString(), "2026-12-31T00:00:00.000Z");
});

test("recurrence includes its final effective date", () => {
  assert.deepEqual(
    listRecurrenceDatesInPeriod({
      startDate: "2026-09-21",
      endDate: "2026-09-21",
      frequency: "monthly",
      period: "2026-09",
    }),
    ["2026-09-21"],
  );
});

test("versioned recurrence preserves the original calendar anchor", () => {
  assert.deepEqual(
    listRecurrenceDatesInPeriod({
      anchorDate: "2026-01-31",
      startDate: "2026-02-28",
      endDate: null,
      frequency: "monthly",
      period: "2026-03",
    }),
    ["2026-03-31"],
  );
});

test("recurrence end date keeps exactly the requested number of occurrences", () => {
  const cases = [
    { frequency: "monthly", startDate: "2026-11-15", occurrenceCount: 12, endDate: "2027-10-15" },
    { frequency: "monthly", startDate: "2026-01-31", occurrenceCount: 3, endDate: "2026-03-31" },
    { frequency: "weekly", startDate: "2026-11-02", occurrenceCount: 4, endDate: "2026-11-23" },
    { frequency: "biweekly", startDate: "2026-11-02", occurrenceCount: 4, endDate: "2026-12-14" },
    { frequency: "quarterly", startDate: "2026-11-10", occurrenceCount: 10, endDate: "2029-02-10" },
    { frequency: "annual", startDate: "2024-02-29", occurrenceCount: 2, endDate: "2025-02-28" },
    {
      frequency: "monthly",
      startDate: "2026-11-25",
      dueDate: "2026-12-05",
      occurrenceCount: 2,
      endDate: "2026-12-05",
    },
  ] as const;

  for (const { endDate, ...input } of cases) {
    const recurrenceEndDate = calculateRecurrenceEndDate(input);
    assert.equal(recurrenceEndDate, endDate, JSON.stringify(input));

    const occurrences = Array.from({ length: 48 }, (_, offset) => {
      const [year, month] = input.startDate.split("-").map(Number);
      const date = new Date(Date.UTC(year, month - 1 + offset, 1));
      return date.toISOString().slice(0, 7);
    }).flatMap((period) =>
      listRecurrenceDatesInPeriod({
        startDate: input.startDate,
        dueDate: "dueDate" in input ? input.dueDate : null,
        endDate: null,
        recurrenceEndDate,
        frequency: input.frequency,
        period,
      }),
    );
    assert.equal(occurrences.length, input.occurrenceCount, JSON.stringify(input));
  }
});

test("recurrence end date counts from the edited occurrence of an anchored series", () => {
  assert.equal(
    calculateRecurrenceEndDate({
      anchorDate: "2026-01-31",
      startDate: "2026-02-28",
      frequency: "monthly",
      occurrenceCount: 3,
    }),
    "2026-04-30",
  );
});

test("recurrence end date is unavailable when occurrences share the same due date", () => {
  assert.equal(
    calculateRecurrenceEndDate({
      startDate: "2026-11-02",
      dueDate: "2026-11-10",
      frequency: "weekly",
      occurrenceCount: 2,
    }),
    null,
  );
});

test("recurrence end date rejects counts outside the supported range", () => {
  for (const occurrenceCount of [0, 1, 2.5, maximumRecurrenceOccurrenceCount + 1]) {
    assert.throws(
      () =>
        calculateRecurrenceEndDate({
          startDate: "2026-11-02",
          frequency: "monthly",
          occurrenceCount,
        }),
      RangeError,
    );
  }
});

test("recurring edit scope selects past, current and future rule versions correctly", () => {
  const versions = [
    { id: "past", startDate: "2026-01-31" },
    { id: "current", startDate: "2026-02-28" },
    { id: "exception", startDate: "2026-03-31" },
    { id: "later", startDate: "2026-04-30" },
  ];
  const selected = (scope: "single" | "future" | "series") =>
    selectRecurringRuleVersionsToUpdate(versions, "current", "2026-02-28", scope).map(
      (rule) => rule.id,
    );

  assert.deepEqual(selected("single"), []);
  assert.deepEqual(selected("future"), ["exception", "later"]);
  assert.deepEqual(selected("series"), ["past", "current", "exception", "later"]);
  assert.deepEqual(
    selectRecurringRuleVersionsToUpdate(
      versions.map((rule) => ({ ...rule, startDate: new Date(`${rule.startDate}T00:00:00Z`) })),
      "current",
      "2026-02-28",
      "future",
    ).map((rule) => rule.id),
    ["exception", "later"],
  );
});

test("transaction selection summarizes visible signed amounts in cents", () => {
  assert.deepEqual(
    summarizeTransactionSelection([
      { amount: 500, origin: "regular", type: "income" },
      { amount: -100.1, origin: "regular", type: "expense" },
      { amount: -219.9, origin: "regular", type: "expense" },
    ]),
    {
      selectedCount: 3,
      inflow: 500,
      outflow: 320,
      balance: 180,
      neutralCount: 0,
    },
  );
});

test("selection excludes technical and neutral movements", () => {
  const items = [
    { amount: -100, origin: "regular", type: "expense" },
    { amount: -100, origin: "invoicePayment", type: "expense" },
    { amount: 250, origin: "accountBalanceAdjustment", type: "income" },
    { amount: -50, origin: "regular", type: "transfer" },
  ] satisfies TransactionSelectionItem[];

  assert.deepEqual(items.map(isTransactionSelectionItemSelectable), [true, false, false, false]);
  assert.deepEqual(summarizeTransactionSelection(items), {
    selectedCount: 4,
    inflow: 0,
    outflow: 100,
    balance: -100,
    neutralCount: 3,
  });
});

test("two amount shares conserve cents when editing either participant", () => {
  assert.deepEqual(rebalanceTwoAmountShares(100, 35.25), [35.25, 64.75]);
  assert.deepEqual(rebalanceTwoAmountShares(10.01, 3.33), [3.33, 6.68]);
  assert.deepEqual(rebalanceTwoAmountShares(0.3, 0.1), [0.1, 0.2]);
  assert.deepEqual(rebalanceTwoAmountShares(10, 0), [0, 10]);
  assert.deepEqual(rebalanceTwoAmountShares(10, 10), [10, 0]);
  assert.deepEqual(rebalanceTwoAmountShares(10, 3.335), [3.34, 6.66]);
  for (const [total, edited] of [
    [10, -1],
    [10, 11],
    [NaN, 1],
    [10, Infinity],
  ]) {
    assert.throws(() => rebalanceTwoAmountShares(total, edited), RangeError);
  }
});

test("two percentage shares complement the edited input without changing precision", () => {
  assert.deepEqual(rebalanceTwoPercentageShares(33.33), [33.33, 66.67]);
  assert.deepEqual(rebalanceTwoPercentageShares(0), [0, 100]);
  assert.deepEqual(rebalanceTwoPercentageShares(100), [100, 0]);
  assert.deepEqual(rebalanceTwoPercentageShares(33.333), [33.333, 66.667]);
  for (const percentage of [-1, 101, NaN, Infinity]) {
    assert.throws(() => rebalanceTwoPercentageShares(percentage), RangeError);
  }
});

test("installment splits conserve both purchase totals and each person's responsibility", () => {
  for (const total of [100.01, 199.99, 999_999.99]) {
    for (const count of [2, 3, 7, 12, 60]) {
      for (const peopleCount of [2, 3, 5]) {
        const installments = splitAmountIntoInstallments(total, count);
        const shares = splitAmountEqually(total, peopleCount);
        const allocations = allocateInstallmentShares(installments, shares);
        const cents = (amount: number) => Math.round(amount * 100);
        assert.equal(
          installments.reduce((sum, value) => sum + cents(value), 0),
          cents(total),
        );
        allocations.forEach((row, index) => {
          assert.equal(
            row.reduce((sum, value) => sum + cents(value), 0),
            cents(installments[index]),
          );
          assert.ok(row.every((value) => value >= 0.01));
        });
        shares.forEach((share, index) => {
          assert.equal(
            allocations.reduce((sum, row) => sum + cents(row[index]), 0),
            cents(share),
          );
        });
      }
    }
  }
});

test("installment allocation rejects mismatched totals and installments too small for every person", () => {
  for (const [installments, shares] of [
    [
      [1, 1],
      [1, 2],
    ],
    [
      [0.01, 0.01],
      [0.01, 0.01],
    ],
    [
      [1, Infinity],
      [1, 1],
    ],
    [[], [1, 1]],
    [[2], [2]],
  ])
    assert.throws(() => allocateInstallmentShares(installments, shares), RangeError);
});

test("uneven installments are allocated whenever every person can get a cent of each one", () => {
  assert.deepEqual(allocateInstallmentShares([6.76, 0.02], [6.76, 0.02]), [
    [6.75, 0.01],
    [0.01, 0.01],
  ]);

  const cents = (values: number[]) => values.map((value) => Math.round(value * 100));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  for (let first = 2; first <= 12; first += 1) {
    for (let second = 2; second <= 12; second += 1) {
      for (let third = 2; third <= 12; third += 1) {
        const total = first + second + third;
        for (let share = 3; share <= total - 3; share += 1) {
          const rows = allocateInstallmentShares(
            [first / 100, second / 100, third / 100],
            [share / 100, (total - share) / 100],
          ).map(cents);
          assert.deepEqual(rows.map(sum), [first, second, third]);
          assert.equal(sum(rows.map((row) => row[0] as number)), share);
          assert.ok(rows.flat().every((value) => value >= 1));
        }
      }
    }
  }
});

test("a purchase needs at least one cent per installment and per person", () => {
  const schedule = (totalAmount: number, installmentCount: number, startInstallment = 1) =>
    buildTrackedInstallmentSchedule({
      totalAmount,
      installmentCount,
      startInstallment,
      basePeriod: "2026-10",
      paymentMethod: "pix",
    });
  for (const [total, count, start] of [
    [0.01, 2, 1],
    [0.02, 3, 1],
    [0.59, 60, 1],
    [0.02, 3, 3],
  ] as const) {
    assert.throws(() => schedule(total, count, start), InstallmentAmountTooSmallError);
  }
  assert.deepEqual(
    schedule(0.02, 2).map((item) => item.amount),
    [0.01, 0.01],
  );
  assert.equal(schedule(0.6, 60).length, 60);
  assert.throws(
    () => allocateInstallmentShares([0.01, 0.01], [0.01, 0.01]),
    InstallmentAmountTooSmallError,
  );
});

test("tracking a purchase from a later installment preserves numbering, month-end dates and pending siblings", () => {
  const result = buildTrackedInstallmentSchedule({
    totalAmount: 100.01,
    installmentCount: 4,
    startInstallment: 2,
    basePeriod: "2020-01",
    dueDate: "2020-01-31",
    paymentMethod: "pix",
    initialSettlement: true,
  });
  assert.deepEqual(result, [
    {
      currentInstallment: 2,
      amount: 25,
      period: "2020-01",
      dueDate: "2020-01-31",
      isSettled: true,
    },
    {
      currentInstallment: 3,
      amount: 25,
      period: "2020-02",
      dueDate: "2020-02-29",
      isSettled: false,
    },
    {
      currentInstallment: 4,
      amount: 25,
      period: "2020-03",
      dueDate: "2020-03-31",
      isSettled: false,
    },
  ]);
  assert.throws(
    () =>
      buildTrackedInstallmentSchedule({
        totalAmount: 100,
        installmentCount: 3,
        startInstallment: 2,
        trackedAmounts: [60, 60],
        basePeriod: "2020-01",
        paymentMethod: "pix",
      }),
    RangeError,
  );
});

test("bulk actions only reach user-editable movements", () => {
  const regular = {
    origin: "regular",
    type: "expense",
    paymentMethod: "pix",
    cardId: null,
    isSettled: false,
    refundedAmount: 0,
  } satisfies BulkTransactionTarget;
  const generated = { ...regular, origin: "personSettlement" } satisfies BulkTransactionTarget;
  const onCard = {
    ...regular,
    paymentMethod: "credit_card",
    cardId: "card",
  } satisfies BulkTransactionTarget;
  const settled = { ...regular, isSettled: true } satisfies BulkTransactionTarget;
  const refunded = { ...regular, refundedAmount: 10 } satisfies BulkTransactionTarget;
  const refund = { ...regular, origin: "refund", type: "income" } satisfies BulkTransactionTarget;

  assert.equal(canApplyBulkTransactionAction(regular, "rename"), true);
  assert.equal(canApplyBulkTransactionAction(generated, "rename"), false);
  assert.equal(canApplyBulkTransactionAction(regular, "tag"), true);
  assert.equal(canApplyBulkTransactionAction(generated, "tag"), false);
  assert.equal(canApplyBulkTransactionAction(regular, "settle"), true);
  assert.equal(canApplyBulkTransactionAction(settled, "settle"), false);
  assert.equal(canApplyBulkTransactionAction(settled, "unsettle"), true);
  assert.equal(canApplyBulkTransactionAction(onCard, "settle"), false);
  assert.equal(canApplyBulkTransactionAction(regular, "delete"), true);
  assert.equal(canApplyBulkTransactionAction(refund, "delete"), true);
  assert.equal(canApplyBulkTransactionAction(refunded, "delete"), false);
  assert.equal(canApplyBulkTransactionAction(generated, "delete"), false);
});

test("bulk categorization requires a matching user category", () => {
  const expense = {
    origin: "regular",
    type: "expense",
    paymentMethod: "pix",
    cardId: null,
    isSettled: true,
    refundedAmount: 0,
  } satisfies BulkTransactionTarget;

  assert.equal(canAssignBulkCategory(expense, { type: "expense", isSystem: false }), true);
  assert.equal(canAssignBulkCategory(expense, { type: "income", isSystem: false }), false);
  assert.equal(canAssignBulkCategory(expense, { type: "expense", isSystem: true }), false);
  assert.equal(
    canAssignBulkCategory(
      { ...expense, origin: "invoicePayment" },
      { type: "expense", isSystem: false },
    ),
    false,
  );
});

test("identifies the transfer leg from the posting account", () => {
  assert.equal(getTransferLeg({ accountId: "a", sourceAccountId: "a" }), "source");
  assert.equal(getTransferLeg({ accountId: "b", sourceAccountId: "a" }), "destination");
});

test("merges both legs of a transfer into one unsigned entry", () => {
  type Entry = {
    id: string;
    transferId: string | null;
    amount: number;
    displayAmount: number;
    transferLeg: "source" | "destination" | "both" | null;
  };
  const entries: Entry[] = [
    { id: "in", transferId: "t1", amount: 100, displayAmount: 100, transferLeg: "destination" },
    { id: "expense", transferId: null, amount: -30, displayAmount: 30, transferLeg: null },
    { id: "out", transferId: "t1", amount: -100, displayAmount: 100, transferLeg: "source" },
    { id: "lonely", transferId: "t2", amount: 50, displayAmount: 50, transferLeg: "destination" },
  ];

  const merged = mergeTransferLegs(entries, (entry) => entry.transferId);

  assert.deepEqual(
    merged.map(({ id, amount, transferLeg }) => ({ id, amount, transferLeg })),
    [
      { id: "out", amount: 100, transferLeg: "both" },
      { id: "expense", amount: -30, transferLeg: null },
      { id: "lonely", amount: 50, transferLeg: "destination" },
    ],
  );
});

test("a recurring transfer occurrence projects the same signed legs as a persisted transfer", () => {
  assert.deepEqual(
    projectTransferOccurrenceLegs({
      sourceAccountId: "source",
      destinationAccountId: "destination",
      amount: -300.01,
    }),
    [
      { accountId: "source", amount: -300.01, transferLeg: "source" },
      { accountId: "destination", amount: 300.01, transferLeg: "destination" },
    ],
  );
  assert.throws(() =>
    projectTransferOccurrenceLegs({
      sourceAccountId: "same",
      destinationAccountId: "same",
      amount: 1,
    }),
  );
});

test("a biweekly recurrence repeats every 14 days across month and year boundaries", () => {
  const datesIn = (period: string, startDate = "2026-01-05") =>
    listRecurrenceDatesInPeriod({ startDate, endDate: null, frequency: "biweekly", period });
  assert.deepEqual(datesIn("2026-01"), ["2026-01-05", "2026-01-19"]);
  assert.deepEqual(datesIn("2026-02"), ["2026-02-02", "2026-02-16"]);
  // Some months hold three occurrences, as in a pay-every-other-week schedule.
  assert.deepEqual(datesIn("2026-03"), ["2026-03-02", "2026-03-16", "2026-03-30"]);
  assert.deepEqual(datesIn("2027-01"), ["2027-01-04", "2027-01-18"]);
  assert.deepEqual(datesIn("2025-12"), [], "nothing before the start");
  assert.deepEqual(
    listRecurrenceDatesInPeriod({
      startDate: "2026-01-05",
      endDate: null,
      recurrenceEndDate: "2026-02-02",
      frequency: "biweekly",
      period: "2026-02",
    }),
    ["2026-02-02"],
    "the deadline is inclusive",
  );
});

test("a transaction is upcoming only after today and while it is not settled", () => {
  const today = "2026-12-18";
  const isUpcoming = (purchaseDate: string, isSettled: boolean | null) =>
    isUpcomingTransaction({ purchaseDate, isSettled }, today);

  assert.equal(isUpcoming("2026-12-19", false), true);
  assert.equal(isUpcoming("2026-12-19", null), true, "a future card charge");
  assert.equal(isUpcoming("2026-12-19", true), false, "paid ahead of time");
  assert.equal(isUpcoming("2026-12-18", false), false, "today already happened");
  assert.equal(isUpcoming("2026-12-01", false), false, "late, not upcoming");
});

test("the purchase months scanned for an invoice cover every card closing rule", () => {
  for (let dueDay = 1; dueDay <= 31; dueDay += 1) {
    for (let days = 1; days <= 31; days += 1) {
      for (const closingRule of [
        { type: "fixedDay" as const, closingDay: days, closingDayPurchasesNextInvoice: true },
        { type: "daysBeforeDue" as const, days, mode: "calendarDays" as const },
        { type: "daysBeforeDue" as const, days, mode: "weekdays" as const },
      ]) {
        for (const purchaseDate of ["2027-01-01", "2027-01-30", "2027-01-31", "2028-02-29"]) {
          const period = deriveTransactionPeriod({
            paymentMethod: "credit_card",
            purchaseDate,
            card: { closingDay: null, closingRule, dueDay },
          });
          assert.ok(
            listInvoicePurchasePeriods(period).includes(purchaseDate.slice(0, 7)),
            `${purchaseDate} -> ${period} (${JSON.stringify(closingRule)}, due ${dueDay})`,
          );
        }
      }
    }
  }
});

test("OFX amounts keep their value with or without grouped thousands", () => {
  const readAmount = (amount: string) =>
    parseOfxStatement(
      `<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>${amount}<FITID>1<MEMO>Loja</STMTTRN></OFX>`,
    ).transactions.map((transaction) => [transaction.type, transaction.amount]);

  for (const amount of ["-1234.56", "-1234,56", "-1.234,56", "-1,234.56"]) {
    assert.deepEqual(readAmount(amount), [["expense", 1234.56]], amount);
  }
  assert.deepEqual(readAmount("1.234.567,89"), [["income", 1234567.89]]);
  assert.deepEqual(readAmount("+1.234.567"), [["income", 1234567]]);
  assert.deepEqual(readAmount("-.50"), [["expense", 0.5]]);
  assert.throws(() => readAmount("1,23,45"), /No valid transactions/);
});

test("shortened names never split an emoji", () => {
  for (let length = 150; length <= 160; length += 1) {
    const name = truncateTransactionName(`${"a".repeat(length)}😀${"b".repeat(10)}`);
    assert.ok(name.length <= 160);
    assert.ok(name.endsWith("…"));
    assert.doesNotThrow(() => encodeURIComponent(name));
  }
  assert.equal(truncateTransactionName("a".repeat(160)), "a".repeat(160));
});
