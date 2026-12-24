import assert from "node:assert/strict";
import { test } from "node:test";
import {
  areInvoiceDatesNearPeriod,
  type CardClosingRule,
  calculateCardCycleSpending,
  calculateCardInvoiceHistory,
  calculateCardInvoiceSummary,
  calculateUsedCardLimit,
  carryInvoiceCredits,
  compareCardCycleSpending,
  compareCardCycleSpendingByPerson,
  exceedsCardLimit,
  getInvoiceDates,
} from "./cards";
import { deriveTransactionPeriod } from "./transactions";

test("closing-day purchases follow the card option across fixed and variable cycles", () => {
  const cases: {
    period: string;
    rule: CardClosingRule;
    dueDay: number;
    nominalClosingDate: string;
    effectiveClosingDate: string;
    nextPeriod: string;
  }[] = [
    {
      period: "2026-10",
      rule: { type: "fixedDay", closingDay: 5 },
      dueDay: 10,
      nominalClosingDate: "2026-10-05",
      effectiveClosingDate: "2026-10-04",
      nextPeriod: "2026-11",
    },
    {
      period: "2026-12",
      rule: { type: "fixedDay", closingDay: 20 },
      dueDay: 10,
      nominalClosingDate: "2026-11-20",
      effectiveClosingDate: "2026-11-19",
      nextPeriod: "2027-01",
    },
    {
      period: "2026-01",
      rule: { type: "fixedDay", closingDay: 1 },
      dueDay: 10,
      nominalClosingDate: "2026-01-01",
      effectiveClosingDate: "2025-12-31",
      nextPeriod: "2026-02",
    },
    {
      period: "2026-03",
      rule: { type: "fixedDay", closingDay: 31 },
      dueDay: 10,
      nominalClosingDate: "2026-02-28",
      effectiveClosingDate: "2026-02-27",
      nextPeriod: "2026-04",
    },
    {
      period: "2024-03",
      rule: { type: "fixedDay", closingDay: 31 },
      dueDay: 10,
      nominalClosingDate: "2024-02-29",
      effectiveClosingDate: "2024-02-28",
      nextPeriod: "2024-04",
    },
    {
      period: "2026-10",
      rule: { type: "daysBeforeDue", days: 7, mode: "calendarDays" },
      dueDay: 10,
      nominalClosingDate: "2026-10-05",
      effectiveClosingDate: "2026-10-04",
      nextPeriod: "2026-11",
    },
    {
      period: "2026-10",
      rule: { type: "daysBeforeDue", days: 5, mode: "weekdays" },
      dueDay: 10,
      nominalClosingDate: "2026-10-05",
      effectiveClosingDate: "2026-10-04",
      nextPeriod: "2026-11",
    },
  ];
  for (const item of cases) {
    for (const enabled of [false, true]) {
      const card = {
        closingDay: null,
        dueDay: item.dueDay,
        closingRule: { ...item.rule, closingDayPurchasesNextInvoice: enabled },
      };
      const dates = getInvoiceDates({ ...card, period: item.period });
      assert.equal(
        dates.closingDate,
        enabled ? item.effectiveClosingDate : item.nominalClosingDate,
      );
      assert.equal(
        dates.dueDate,
        getInvoiceDates({ ...card, closingRule: item.rule, period: item.period }).dueDate,
      );
      assert.equal(
        deriveTransactionPeriod({
          paymentMethod: "credit_card",
          card,
          purchaseDate: item.nominalClosingDate,
        }),
        enabled ? item.nextPeriod : item.period,
      );
      assert.equal(
        deriveTransactionPeriod({
          paymentMethod: "credit_card",
          card,
          purchaseDate: item.effectiveClosingDate,
        }),
        item.period,
      );
    }
  }
});

test("an enabled card closes on the nominal closing day and retains protected invoice dates", () => {
  const input = {
    period: "2026-10",
    limit: 1000,
    closingDay: 5,
    dueDay: 10,
    closingRule: { type: "fixedDay" as const, closingDay: 5, closingDayPurchasesNextInvoice: true },
    today: "2026-10-05",
    paymentStatus: "pending" as const,
    movements: [],
    paidPeriods: [],
  };
  assert.equal(calculateCardInvoiceSummary({ ...input, today: "2026-10-04" }).status, "open");
  assert.equal(calculateCardInvoiceSummary(input).status, "closed");
  for (const protection of [{ datesCustomized: true }, { hasPayments: true }]) {
    const summary = calculateCardInvoiceSummary({
      ...input,
      ...protection,
      persistedClosingDate: "2026-10-05",
      persistedDueDate: "2026-10-12",
    });
    assert.equal(summary.closingDate, "2026-10-05");
    assert.equal(summary.dueDate, "2026-10-12");
  }
});

test("used card limit is what is still owed on each unpaid invoice", () => {
  const movements = [
    { period: "2026-08", amount: -300 },
    { period: "2026-09", amount: -100 },
    { period: "2026-09", amount: 10 },
    { period: "2026-10", amount: -0.22 },
  ];
  const payments = [
    { period: "2026-08", amount: 300 },
    { period: "2026-09", amount: 60 },
  ];
  assert.equal(calculateUsedCardLimit({ movements, payments, paidPeriods: ["2026-08"] }), 30.22);
  // A credit left on one invoice does not free the limit used by another.
  assert.equal(
    calculateUsedCardLimit({
      movements: [...movements, { period: "2026-11", amount: 50 }],
      payments,
      paidPeriods: ["2026-08"],
    }),
    30.22,
  );
});

test("a purchase may use the whole available limit and not a cent more", () => {
  assert.equal(exceedsCardLimit({ limit: 0.42, used: 0.22, amount: 0.2 }), false);
  assert.equal(exceedsCardLimit({ limit: 100, used: 40, amount: 60 }), false);
  assert.equal(exceedsCardLimit({ limit: 100, used: 40, amount: 60.01 }), true);
});

test("card cycle spending groups net movements by purchase day across month boundaries", () => {
  const result = calculateCardCycleSpending({
    previousClosingDate: "2026-08-30",
    closingDate: "2026-09-03",
    movements: [
      { purchaseDate: "2026-08-30", amount: -90 },
      { purchaseDate: "2026-08-31", amount: -100.1 },
      { purchaseDate: "2026-08-31", amount: 25 },
      { purchaseDate: "2026-09-02", amount: -0.2 },
      { purchaseDate: "2026-09-04", amount: -50 },
    ],
  });

  assert.deepEqual(result, {
    startDate: "2026-08-31",
    endDate: "2026-09-03",
    openingAmount: 140,
    totalAmount: 215.3,
    peakDay: { date: "2026-08-31", amount: 75.1 },
    daily: [
      { date: "2026-08-31", amount: 75.1, cumulativeAmount: 215.1 },
      { date: "2026-09-01", amount: 0, cumulativeAmount: 215.1 },
      { date: "2026-09-02", amount: 0.2, cumulativeAmount: 215.3 },
      { date: "2026-09-03", amount: 0, cumulativeAmount: 215.3 },
    ],
  });
});

test("a cycle stretched by a far closing date keeps the total in at most a year of days", () => {
  const result = calculateCardCycleSpending({
    previousClosingDate: "2026-08-30",
    closingDate: "9999-12-30",
    movements: [
      { purchaseDate: "2026-09-10", amount: -100 },
      { purchaseDate: "9999-12-01", amount: -50 },
    ],
  });
  assert.equal(result.daily.length, 366);
  assert.equal(result.openingAmount, 100);
  assert.equal(result.totalAmount, 150);
});

test("custom invoice dates may move up to three months across a year boundary", () => {
  const near = { closingDate: "2026-10-31", dueDate: "2027-04-01", period: "2027-01" };
  assert.equal(areInvoiceDatesNearPeriod(near), true);
  assert.equal(areInvoiceDatesNearPeriod({ ...near, closingDate: "2026-09-30" }), false);
  assert.equal(areInvoiceDatesNearPeriod({ ...near, dueDate: "2027-05-01" }), false);
});

test("older installments remain in the opening amount without inventing a purchase day", () => {
  const result = calculateCardCycleSpending({
    previousClosingDate: "2026-02-20",
    closingDate: "2026-03-20",
    movements: [{ purchaseDate: "2026-01-05", amount: -40 }],
  });

  assert.equal(result.openingAmount, 40);
  assert.equal(result.totalAmount, 40);
  assert.equal(result.peakDay, null);
  assert.equal(result.daily.length, 28);
  assert.ok(result.daily.every((day) => day.amount === 0 && day.cumulativeAmount === 40));
});

test("cycle comparison matches the same day of the cycle, including the opening amount", () => {
  const previous = calculateCardCycleSpending({
    previousClosingDate: "2026-07-31",
    closingDate: "2026-08-05",
    movements: [
      { purchaseDate: "2026-06-10", amount: -10 },
      { purchaseDate: "2026-08-01", amount: -100 },
      { purchaseDate: "2026-08-03", amount: -50.5 },
    ],
  });
  const current = calculateCardCycleSpending({
    previousClosingDate: "2026-08-31",
    closingDate: "2026-09-04",
    movements: [
      { purchaseDate: "2026-09-01", amount: -40 },
      { purchaseDate: "2026-09-02", amount: -300.25 },
    ],
  });

  const { daily, comparison } = compareCardCycleSpending({
    current,
    previous,
    today: "2026-09-03",
  });

  assert.deepEqual(
    daily.map((entry) => entry.previousCumulativeAmount),
    [110, 110, 160.5, 160.5],
  );
  assert.deepEqual(comparison, {
    isClosed: false,
    dayOfCycle: 3,
    currentAmount: 340.25,
    previousAmount: 160.5,
    differenceAmount: 179.75,
    trend: "above",
  });
});

test("cycle comparison holds the previous total when the current cycle is longer", () => {
  const previous = calculateCardCycleSpending({
    previousClosingDate: "2026-01-31",
    closingDate: "2026-02-02",
    movements: [{ purchaseDate: "2026-02-01", amount: -80 }],
  });
  const current = calculateCardCycleSpending({
    previousClosingDate: "2026-02-28",
    closingDate: "2026-03-04",
    movements: [{ purchaseDate: "2026-03-01", amount: -30 }],
  });

  const { daily, comparison } = compareCardCycleSpending({
    current,
    previous,
    today: "2026-03-04",
  });

  assert.equal(daily.at(-1)?.previousCumulativeAmount, 80);
  assert.equal(comparison?.trend, "below");
  assert.equal(comparison?.differenceAmount, 50);
});

test("closed cycles compare final totals and cycles without a reference are skipped", () => {
  const previous = calculateCardCycleSpending({
    previousClosingDate: "2026-04-30",
    closingDate: "2026-05-02",
    movements: [{ purchaseDate: "2026-05-01", amount: -20 }],
  });
  const current = calculateCardCycleSpending({
    previousClosingDate: "2026-05-31",
    closingDate: "2026-06-02",
    movements: [{ purchaseDate: "2026-06-02", amount: -20 }],
  });
  const empty = calculateCardCycleSpending({
    previousClosingDate: "2026-04-30",
    closingDate: "2026-05-02",
    movements: [],
  });

  assert.deepEqual(
    compareCardCycleSpending({ current, previous, today: "2026-07-10" }).comparison,
    {
      isClosed: true,
      dayOfCycle: 2,
      currentAmount: 20,
      previousAmount: 20,
      differenceAmount: 0,
      trend: "equal",
    },
  );
  assert.equal(
    compareCardCycleSpending({ current, previous, today: "2026-05-20" }).comparison,
    null,
  );
  assert.equal(
    compareCardCycleSpending({ current, previous: empty, today: "2026-06-01" }).comparison,
    null,
  );
});

test("cycle comparison by person counts a split purchase for each person by their share", () => {
  const people = compareCardCycleSpendingByPerson({
    current: {
      previousClosingDate: "2026-05-31",
      closingDate: "2026-06-03",
      movements: [
        {
          personId: "ana",
          purchaseDate: "2026-06-01",
          amount: -55.9,
          shares: [
            { personId: "ana", amount: -35.9 },
            { personId: "bia", amount: -20 },
          ],
        },
        { personId: "ana", purchaseDate: "2026-06-02", amount: -10, shares: null },
      ],
    },
    previous: {
      previousClosingDate: "2026-04-30",
      closingDate: "2026-05-03",
      movements: [
        {
          personId: "ana",
          purchaseDate: "2026-05-01",
          amount: -55.9,
          shares: [
            { personId: "ana", amount: -35.9 },
            { personId: "bia", amount: -20 },
          ],
        },
      ],
    },
    today: "2026-06-10",
  });

  assert.deepEqual(
    people.map(({ personId, totalAmount, peakDay, comparison, daily }) => ({
      personId,
      totalAmount,
      peakDay,
      previousAmount: comparison?.previousAmount,
      dailyTotals: daily
        .filter((entry) => entry.amount > 0)
        .map(({ date, amount, cumulativeAmount, previousCumulativeAmount }) => ({
          date,
          amount,
          cumulativeAmount,
          previousCumulativeAmount,
        })),
    })),
    [
      {
        personId: "ana",
        totalAmount: 45.9,
        peakDay: { date: "2026-06-01", amount: 35.9 },
        previousAmount: 35.9,
        dailyTotals: [
          {
            date: "2026-06-01",
            amount: 35.9,
            cumulativeAmount: 35.9,
            previousCumulativeAmount: 35.9,
          },
          {
            date: "2026-06-02",
            amount: 10,
            cumulativeAmount: 45.9,
            previousCumulativeAmount: 35.9,
          },
        ],
      },
      {
        personId: "bia",
        totalAmount: 20,
        peakDay: { date: "2026-06-01", amount: 20 },
        previousAmount: 20,
        dailyTotals: [
          {
            date: "2026-06-01",
            amount: 20,
            cumulativeAmount: 20,
            previousCumulativeAmount: 20,
          },
        ],
      },
    ],
  );
});

test("cycle comparison by person compares each share and adds up to the invoice", () => {
  const current = {
    previousClosingDate: "2026-05-31",
    closingDate: "2026-06-03",
    movements: [
      { personId: "ana", purchaseDate: "2026-06-01", amount: -30 },
      { personId: "bia", purchaseDate: "2026-06-02", amount: -45.5 },
      { personId: "ana", purchaseDate: "2026-06-03", amount: -99 },
      { personId: "caio", purchaseDate: "2026-06-01", amount: -12 },
    ],
  };
  const previous = {
    previousClosingDate: "2026-04-30",
    closingDate: "2026-05-03",
    movements: [
      { personId: "ana", purchaseDate: "2026-05-01", amount: -50 },
      { personId: "bia", purchaseDate: "2026-05-02", amount: -45.5 },
      { personId: "duda", purchaseDate: "2026-05-01", amount: -8 },
    ],
  };

  const people = compareCardCycleSpendingByPerson({ current, previous, today: "2026-06-02" });

  assert.deepEqual(
    people.map(({ personId, totalAmount, comparison }) => ({
      personId,
      totalAmount,
      currentAmount: comparison?.currentAmount,
      previousAmount: comparison?.previousAmount,
      differenceAmount: comparison?.differenceAmount,
      trend: comparison?.trend,
    })),
    [
      {
        personId: "ana",
        totalAmount: 129,
        currentAmount: 30,
        previousAmount: 50,
        differenceAmount: 20,
        trend: "below",
      },
      {
        personId: "bia",
        totalAmount: 45.5,
        currentAmount: 45.5,
        previousAmount: 45.5,
        differenceAmount: 0,
        trend: "equal",
      },
      {
        personId: "caio",
        totalAmount: 12,
        currentAmount: undefined,
        previousAmount: undefined,
        differenceAmount: undefined,
        trend: undefined,
      },
      {
        personId: "duda",
        totalAmount: 0,
        currentAmount: 0,
        previousAmount: 8,
        differenceAmount: 8,
        trend: "below",
      },
    ],
  );
  assert.equal(
    people.reduce((sum, person) => sum + person.totalAmount, 0),
    calculateCardCycleSpending(current).totalAmount,
  );
});

test("invoice history groups movements by invoice period and offsets credits", () => {
  assert.deepEqual(
    calculateCardInvoiceHistory(
      [
        { period: "2026-02", amount: -100.1 },
        { period: "2026-02", amount: -0.2 },
        { period: "2026-02", amount: 25 },
        { period: "2026-03", amount: 40 },
      ],
      ["2026-02", "2026-03", "2026-04"],
    ),
    [
      { period: "2026-02", amount: 75.3 },
      { period: "2026-03", amount: 0 },
      { period: "2026-04", amount: 0 },
    ],
  );
});

test("card invoice summary reports paid and remaining amounts of the period", () => {
  const input = {
    period: "2026-10",
    limit: 1000,
    closingDay: 5,
    dueDay: 10,
    today: "2026-10-20",
    paymentStatus: "pending" as const,
    movements: [
      { period: "2026-10", amount: -300 },
      { period: "2026-11", amount: -50 },
    ],
    payments: [
      { period: "2026-10", amount: 120.4 },
      { period: "2026-09", amount: 75 },
    ],
    paidPeriods: [],
  };
  const pending = calculateCardInvoiceSummary(input);
  assert.equal(pending.paidAmount, 120.4);
  assert.equal(pending.remainingAmount, 179.6);

  const paid = calculateCardInvoiceSummary({ ...input, paymentStatus: "paid" });
  assert.equal(paid.paidAmount, 120.4);
  assert.equal(paid.remainingAmount, 0);
});

test("an invoice is paid once its payments cover what is left after a refund", () => {
  const statusWith = (refund: number, paid: number) =>
    calculateCardInvoiceSummary({
      period: "2026-10",
      limit: 1000,
      closingDay: 5,
      dueDay: 10,
      today: "2026-10-20",
      paymentStatus: "pending",
      paidPeriods: [],
      movements: [
        { period: "2026-10", amount: -120 },
        { period: "2026-10", amount: refund },
        { period: "2026-11", amount: -50 },
      ],
      payments: [
        { period: "2026-10", amount: paid },
        { period: "2026-09", amount: 500 },
      ],
    }).status;

  assert.equal(statusWith(19.99, 100), "overdue");
  assert.equal(statusWith(20, 100), "paid");
  assert.equal(statusWith(30, 100), "paid");
  assert.equal(statusWith(120, 100), "paid");
  assert.equal(statusWith(120, 0), "closed");
});

test("an invoice with nothing to pay closes but is never overdue", () => {
  const input = {
    period: "2026-10",
    limit: 1000,
    closingDay: 5,
    dueDay: 10,
    paymentStatus: "pending" as const,
    paidPeriods: [],
  };
  const statusOn = (today: string, movements: { period: string; amount: number }[]) =>
    calculateCardInvoiceSummary({ ...input, today, movements }).status;
  const refunded = [
    { period: "2026-10", amount: -50 },
    { period: "2026-10", amount: 50 },
  ];
  for (const movements of [[], refunded]) {
    assert.equal(statusOn("2026-10-05", movements), "open");
    assert.equal(statusOn("2026-10-06", movements), "closed");
    assert.equal(statusOn("2026-10-20", movements), "closed");
  }
  assert.equal(statusOn("2026-10-20", [{ period: "2026-10", amount: -0.01 }]), "overdue");
});

test("a card closing and falling due on the last days of the month keeps one invoice for February", () => {
  const card = { closingDay: 29, dueDay: 30 };
  for (const [period, closingDate, dueDate] of [
    ["2026-01", "2026-01-29", "2026-01-30"],
    ["2026-02", "2026-02-27", "2026-02-28"],
    ["2026-03", "2026-03-29", "2026-03-30"],
    ["2028-02", "2028-02-28", "2028-02-29"],
  ] as const) {
    assert.deepEqual(getInvoiceDates({ ...card, period }), { closingDate, dueDate });
  }
  const invoiceOf = (purchaseDate: string) =>
    deriveTransactionPeriod({ paymentMethod: "credit_card", purchaseDate, card });
  assert.equal(invoiceOf("2026-01-30"), "2026-02");
  assert.equal(invoiceOf("2026-02-15"), "2026-02");
  assert.equal(invoiceOf("2026-02-28"), "2026-03");
});

test("an invoice left with a credit reduces the next ones until the credit is used", () => {
  const movements = [
    { period: "2026-01", personId: "admin", amount: 120 },
    { period: "2026-02", personId: "admin", amount: -50 },
    { period: "2026-04", personId: "admin", amount: -100 },
    { period: "2026-05", personId: "admin", amount: -30 },
  ];
  const { credits, usedPeriods } = carryInvoiceCredits({
    movements,
    payments: [],
    paidPeriods: [],
    throughPeriod: "2026-05",
  });
  assert.deepEqual(credits, [
    { period: "2026-02", personId: "admin", amount: 120 },
    { period: "2026-04", personId: "admin", amount: 70 },
  ]);
  assert.deepEqual(usedPeriods, []);
  // February takes 50 and April the other 70: only 30 of each of the last two are owed.
  assert.deepEqual(
    calculateCardInvoiceHistory(
      [...movements, ...credits],
      ["2026-01", "2026-02", "2026-04", "2026-05"],
    ).map((item) => item.amount),
    [0, 0, 30, 30],
  );
});

test("paying the invoice that used a credit keeps it paid and settles where the credit came from", () => {
  const input = {
    movements: [
      { period: "2026-01", personId: "admin", amount: 80 },
      { period: "2026-02", personId: "admin", amount: -100 },
      { period: "2026-03", personId: "admin", amount: -10 },
    ],
    throughPeriod: "2026-03",
  };
  const credit = [{ period: "2026-02", personId: "admin", amount: 80 }];
  const partial = carryInvoiceCredits({
    ...input,
    payments: [{ period: "2026-02", amount: 5 }],
    paidPeriods: [],
  });
  assert.deepEqual(partial, { credits: credit, usedPeriods: [], coveredPeriods: [] });

  const paid = carryInvoiceCredits({
    ...input,
    payments: [{ period: "2026-02", amount: 20 }],
    paidPeriods: ["2026-02"],
  });
  assert.deepEqual(paid, { credits: credit, usedPeriods: ["2026-01"], coveredPeriods: [] });
});

test("an invoice that a credit covers in full owes nothing before any later payment", () => {
  const cover = (purchase: number) =>
    carryInvoiceCredits({
      movements: [
        { period: "2026-01", personId: "admin", amount: 80 },
        { period: "2026-02", personId: "admin", amount: -purchase },
        { period: "2026-03", personId: "admin", amount: -100 },
      ],
      payments: [],
      paidPeriods: [],
      throughPeriod: "2026-03",
    });
  for (const purchase of [30, 80]) {
    const { coveredPeriods, usedPeriods } = cover(purchase);
    assert.deepEqual(coveredPeriods, ["2026-02"], `purchase of ${purchase}`);
    assert.deepEqual(usedPeriods, [], "the forecast still waits for the credit to be settled");
  }
  assert.deepEqual(cover(81).coveredPeriods, []);
});

test("an invoice already paid in full neither takes nor passes on an older credit", () => {
  const result = carryInvoiceCredits({
    movements: [
      { period: "2026-01", personId: "admin", amount: 80 },
      { period: "2026-02", personId: "admin", amount: -100 },
      { period: "2026-03", personId: "admin", amount: -10 },
    ],
    payments: [{ period: "2026-02", amount: 100 }],
    paidPeriods: ["2026-02"],
    throughPeriod: "2026-03",
  });
  assert.deepEqual(result, { credits: [], usedPeriods: ["2026-01"], coveredPeriods: [] });
});

test("a credit belongs to who has it, after covering what the others spent", () => {
  const { credits } = carryInvoiceCredits({
    movements: [
      { period: "2026-01", personId: "admin", amount: 80 },
      { period: "2026-01", personId: "bruno", amount: 10 },
      { period: "2026-01", personId: "carla", amount: -30 },
    ],
    payments: [],
    paidPeriods: [],
    throughPeriod: "2026-02",
  });
  assert.deepEqual(credits, [
    { period: "2026-02", personId: "admin", amount: 50 },
    { period: "2026-02", personId: "bruno", amount: 10 },
  ]);
});
