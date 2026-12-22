import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDashboardAttentionItems,
  calculateDashboardCategoryBreakdown,
  calculateDashboardExpenseDistribution,
  calculateDashboardHistory,
  calculateDashboardMetrics,
  compareDashboardMetric,
  type DashboardMetricEntry,
} from "./dashboard";

const today = "2026-10-29";

test("attention lists overdue and soon-due items first and skips settled or distant ones", () => {
  const items = buildDashboardAttentionItems({
    today,
    dueSoonDays: 7,
    invoices: [
      {
        cardId: "card-overdue",
        cardName: "Nubank",
        period: "2026-10",
        dueDate: "2026-10-05",
        remainingAmount: 1188.4,
        status: "overdue",
      },
      {
        cardId: "card-paid",
        cardName: "Itaucard",
        period: "2026-10",
        dueDate: "2026-10-22",
        remainingAmount: 0,
        status: "paid",
      },
      {
        cardId: "card-later",
        cardName: "Inter",
        period: "2026-11",
        dueDate: "2026-11-20",
        remainingAmount: 300,
        status: "open",
      },
    ],
    bills: [
      {
        id: "ipva",
        name: "IPVA",
        dueDate: "2026-11-01",
        amount: 684.32,
        isSettled: false,
        status: "due",
      },
      {
        id: "rent",
        name: "Aluguel",
        dueDate: "2026-10-10",
        amount: 2800,
        isSettled: true,
        status: "paid",
      },
    ],
    tasks: [],
    budgets: [
      {
        id: "transport",
        categoryId: "category-transport",
        categoryName: "Transporte",
        usagePercentage: 144,
        exceededAmount: 306.07,
        status: "exceeded",
      },
      {
        id: "food",
        categoryId: "category-food",
        categoryName: "Mercado",
        usagePercentage: 82,
        exceededAmount: 0,
        status: "warning",
      },
    ],
    pendingInboxCount: 5,
  });

  assert.deepEqual(
    items.map((item) => [item.id, item.severity]),
    [
      ["invoice:card-overdue:2026-10", "critical"],
      ["bill:ipva", "warning"],
      ["budget:transport", "warning"],
      ["budget:food", "info"],
      ["inbox:pending", "info"],
    ],
  );
  assert.equal(items[0]?.daysUntilDue, -24);
  assert.equal(items[1]?.daysUntilDue, 3);
  assert.equal(items[3]?.budgetStatus, "warning");
  assert.equal(items[3]?.amount, null);
  assert.equal(items[4]?.count, 5);
});

test("an open bill past its due date is critical even before its status is updated", () => {
  const [item] = buildDashboardAttentionItems({
    today,
    dueSoonDays: 7,
    invoices: [],
    bills: [
      {
        id: "late",
        name: "Luz",
        dueDate: "2026-10-28",
        amount: 150,
        isSettled: false,
        status: "due",
      },
    ],
    tasks: [],
    budgets: [],
    pendingInboxCount: 0,
  });
  assert.equal(item?.severity, "critical");
});

test("attention carries the card logo and the category icon of each item", () => {
  const items = buildDashboardAttentionItems({
    today,
    dueSoonDays: 7,
    invoices: [
      {
        cardId: "card",
        cardName: "Nubank",
        logo: "/logos/nubank.png",
        period: "2026-10",
        dueDate: "2026-10-30",
        remainingAmount: 100,
        status: "open",
      },
    ],
    bills: [
      {
        id: "rent",
        name: "Aluguel",
        categoryIcon: "home",
        dueDate: "2026-10-31",
        amount: 2800,
        isSettled: false,
        status: "due",
      },
    ],
    tasks: [],
    budgets: [
      {
        id: "bars",
        categoryId: "category",
        categoryName: "Bares",
        categoryIcon: null,
        usagePercentage: 120,
        exceededAmount: 50,
        status: "exceeded",
      },
    ],
    pendingInboxCount: 0,
  });
  assert.deepEqual(
    items.map((item) => [item.kind, item.logo, item.categoryIcon]),
    [
      ["invoice", "/logos/nubank.png", null],
      ["bill", null, "home"],
      ["budget", null, null],
    ],
  );
});

test("tasks follow the bill due rule: overdue is critical, within a week is a warning", () => {
  const items = buildDashboardAttentionItems({
    today,
    dueSoonDays: 7,
    invoices: [],
    bills: [],
    tasks: [
      { id: "later", title: "Revisar contrato", dueDate: "2026-11-30" },
      { id: "tomorrow", title: "Pagar escola", dueDate: "2026-10-30" },
      { id: "late", title: "Renovar seguro", dueDate: "2026-10-27" },
    ],
    budgets: [],
    pendingInboxCount: 0,
  });
  assert.deepEqual(
    items.map((item) => [item.id, item.kind, item.severity, item.daysUntilDue, item.title]),
    [
      ["task:late", "task", "critical", -2, "Renovar seguro"],
      ["task:tomorrow", "task", "warning", 1, "Pagar escola"],
    ],
  );
});

test("attention follows the user's due-soon window, like the notification center", () => {
  const input = {
    today,
    invoices: [
      {
        cardId: "card",
        cardName: "Pão de Açúcar",
        period: "2026-11",
        dueDate: "2026-11-04",
        remainingAmount: 1455.9,
        status: "open" as const,
      },
    ],
    bills: [],
    tasks: [],
    budgets: [],
    pendingInboxCount: 0,
  };
  assert.deepEqual(buildDashboardAttentionItems({ ...input, dueSoonDays: 5 }), []);
  assert.deepEqual(
    buildDashboardAttentionItems({ ...input, dueSoonDays: 7 }).map((item) => item.daysUntilDue),
    [6],
  );
});

test("nothing needs attention when everything is settled and within budget", () => {
  assert.deepEqual(
    buildDashboardAttentionItems({
      today,
      dueSoonDays: 7,
      invoices: [],
      bills: [],
      tasks: [],
      budgets: [],
      pendingInboxCount: 0,
    }),
    [],
  );
});

test("metric comparison never reports a tiny drop as -0%", () => {
  assert.deepEqual(compareDashboardMetric(3684.99, 3689.3), {
    change: { kind: "percent", value: 0 },
    trend: "flat",
  });
  assert.deepEqual(compareDashboardMetric(4135.22, 3912.65), {
    change: { kind: "percent", value: 6 },
    trend: "up",
  });
});

test("metric comparison uses the amount when the base is not positive or the sign flips", () => {
  assert.deepEqual(compareDashboardMetric(0, -223.35), {
    change: { kind: "amount", value: 223.35 },
    trend: "up",
  });
  assert.deepEqual(compareDashboardMetric(-50, 100), {
    change: { kind: "amount", value: -150 },
    trend: "down",
  });
  assert.deepEqual(compareDashboardMetric(0, 0), {
    change: { kind: "amount", value: 0 },
    trend: "flat",
  });
});

test("metric comparison bounds extreme percentages", () => {
  assert.deepEqual(compareDashboardMetric(100000, 1), {
    change: { kind: "percent", value: 999 },
    trend: "up",
  });
});

test("category breakdown and expense distribution conserve net totals under cross-group refunds", () => {
  const breakdown = calculateDashboardCategoryBreakdown(
    [
      {
        amount: -100,
        categoryId: "cat-a",
        categoryIcon: null,
        categoryName: "A",
        origin: "regular",
        period: "2026-06",
        excludeFromBalance: false,
        personRole: "admin",
        type: "expense",
      },
      {
        amount: 40,
        categoryId: "cat-b",
        categoryIcon: null,
        categoryName: "B",
        origin: "refund",
        period: "2026-06",
        excludeFromBalance: false,
        personRole: "admin",
        type: "income",
      },
    ],
    "2026-06",
    "2026-05",
  );
  assert.equal(breakdown.expensesTotal, 60);
  assert.equal(
    breakdown.expenses.reduce((sum, item) => sum + Math.round(item.amount * 100), 0),
    6000,
  );
  assert.ok(breakdown.expenses.every((item) => item.amount > 0 && item.percentage <= 100));

  const distribution = calculateDashboardExpenseDistribution(
    [
      {
        amount: -100,
        condition: "single",
        origin: "regular",
        paymentMethod: "pix",
        period: "2026-06",
        excludeFromBalance: false,
        personRole: "admin",
        type: "expense",
      },
      {
        amount: 150,
        condition: "installment",
        origin: "refund",
        paymentMethod: "credit_card",
        period: "2026-06",
        excludeFromBalance: false,
        personRole: "admin",
        type: "income",
      },
    ],
    "2026-06",
  );
  assert.equal(distribution.totalAmount, 0);
  assert.deepEqual(distribution.conditions, []);
  assert.deepEqual(distribution.paymentMethods, []);
});

function metricEntry(
  overrides: Partial<DashboardMetricEntry> &
    Pick<DashboardMetricEntry, "amount" | "period" | "type">,
): DashboardMetricEntry {
  return {
    accountId: "account-main",
    cardId: null,
    excludeFromBalance: false,
    forecastAmount: 0,
    forecastPeriod: null,
    origin: "regular",
    personRole: "admin",
    ...overrides,
  };
}

/** Both legs of a transfer, as the API posts them: outflow on the source, inflow on the destination. */
function transferLegs(input: {
  amount: number;
  destinationExcluded: boolean;
  forecastPeriod?: string;
  period: string;
  sourceExcluded: boolean;
}): DashboardMetricEntry[] {
  const forecastPeriod = input.forecastPeriod ?? null;
  return [
    metricEntry({
      accountId: "account-source",
      amount: -input.amount,
      excludeFromBalance: input.sourceExcluded,
      forecastAmount: forecastPeriod ? -input.amount : 0,
      forecastPeriod,
      period: input.period,
      type: "transfer",
    }),
    metricEntry({
      accountId: "account-destination",
      amount: input.amount,
      excludeFromBalance: input.destinationExcluded,
      forecastAmount: forecastPeriod ? input.amount : 0,
      forecastPeriod,
      period: input.period,
      type: "transfer",
    }),
  ];
}

test("month result is income minus expenses, whatever transfers to or from excluded accounts", () => {
  const entries = [
    metricEntry({ amount: 3679.82, period: "2027-01", type: "income" }),
    metricEntry({ amount: -3341.98, period: "2027-01", type: "expense" }),
    // Saving into an account excluded from the balance.
    ...transferLegs({
      amount: 300,
      destinationExcluded: true,
      forecastPeriod: "2027-01",
      period: "2027-01",
      sourceExcluded: false,
    }),
    metricEntry({ amount: 5332.14, period: "2026-12", type: "income" }),
    metricEntry({ amount: -5712.87, period: "2026-12", type: "expense" }),
    // Withdrawing from an excluded account back into the balance.
    ...transferLegs({
      amount: 1400,
      destinationExcluded: false,
      period: "2026-12",
      sourceExcluded: true,
    }),
    // Transfer between two accounts that count towards the balance.
    ...transferLegs({
      amount: 50,
      destinationExcluded: false,
      period: "2026-12",
      sourceExcluded: false,
    }),
  ];

  const metrics = calculateDashboardMetrics({
    currentAccountBalance: 1000,
    currentPeriod: "2027-01",
    entries,
    previousAccountBalance: 1000,
    previousPeriod: "2026-12",
  });

  assert.deepEqual(
    { income: metrics.income.current, expenses: metrics.expenses.current },
    { income: 3679.82, expenses: 3341.98 },
  );
  assert.equal(metrics.balance.current, 337.84);
  assert.equal(metrics.balance.previous, -380.73);
  // The pending saving still leaves the accounts counted in the balance.
  assert.equal(metrics.projected.current, 700);

  assert.deepEqual(
    calculateDashboardHistory(entries, ["2026-12", "2027-01"]).map((item) => item.balance),
    [-380.73, 337.84],
  );
});

test("a month with only transfers has no result to compare against", () => {
  const entries = transferLegs({
    amount: 300,
    destinationExcluded: true,
    period: "2026-12",
    sourceExcluded: false,
  });

  const metrics = calculateDashboardMetrics({
    currentAccountBalance: 0,
    currentPeriod: "2027-01",
    entries,
    previousAccountBalance: 0,
    previousPeriod: "2026-12",
  });

  assert.equal(metrics.balance.previous, 0);
  assert.equal(metrics.balance.hasPreviousData, false);
});

test("a category credit is reported apart, without shrinking the other categories", () => {
  const entry = {
    categoryIcon: null,
    excludeFromBalance: false,
    origin: "regular" as const,
    period: "2026-09",
    personRole: "admin" as const,
    type: "expense" as const,
  };
  const breakdown = calculateDashboardCategoryBreakdown(
    [
      { ...entry, amount: -300, categoryId: "food", categoryName: "Mercado" },
      { ...entry, amount: -100, categoryId: "home", categoryName: "Casa" },
      {
        ...entry,
        amount: 40,
        categoryId: "travel",
        categoryName: "Viagem",
        origin: "refund",
        type: "income",
      },
      {
        ...entry,
        amount: -999,
        categoryId: "food",
        categoryName: "Mercado",
        excludeFromBalance: true,
      },
    ],
    "2026-09",
    "2026-08",
  );

  assert.deepEqual(
    breakdown.expenses.map((item) => [item.categoryName, item.amount]),
    [
      ["Mercado", 270],
      ["Casa", 90],
    ],
  );
  assert.deepEqual(
    breakdown.expensesBeforeCredits.map((item) => [
      item.categoryName,
      item.amount,
      item.percentage,
    ]),
    [
      ["Mercado", 300, 75],
      ["Casa", 100, 25],
    ],
  );
  assert.deepEqual(breakdown.expenseCredits, [
    { categoryId: "travel", categoryName: "Viagem", amount: 40, count: 1 },
  ]);
  assert.equal(breakdown.expensesTotal, 360);
});
