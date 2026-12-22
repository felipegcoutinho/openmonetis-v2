import assert from "node:assert/strict";
import test from "node:test";
import {
  assertBudgetRuleFits,
  type BudgetRecurringRule,
  BudgetRuleError,
  calculateBudgetOverview,
  calculateBudgetProgress,
  calculateBudgetSpending,
  planBudgetRuleAmountChange,
  planBudgetRuleStop,
  resolveBudgetLimits,
} from "./budgets";

test("keeps category excess separate from remaining limits", () => {
  const result = calculateBudgetOverview(
    [
      { categoryId: "food", amount: 100 },
      { categoryId: "transport", amount: 300 },
    ],
    {
      actualByCategory: new Map([
        ["food", 150],
        ["transport", 100],
      ]),
      projectedByCategory: new Map([["food", 50]]),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
  );
  assert.equal(result.availableAmount, 200);
  assert.equal(result.exceededAmount, 100);
  assert.equal(result.committedAmount, 300);
  assert.equal(result.usagePercentage, 75);
});

test("budget status and percentage reach 80% and 100% only when the amount does", () => {
  for (const [limit, spent, usagePercentage, status] of [
    [1000, 799.5, 79.9, "onTrack"],
    [1000, 799.96, 79.9, "onTrack"],
    [1000, 799.99, 79.9, "onTrack"],
    [1000, 800, 80, "warning"],
    [1000, 800.01, 80, "warning"],
    [1000, 999.49, 99.9, "warning"],
    [1000, 999.99, 99.9, "warning"],
    [1000, 1000, 100, "reached"],
    [1000, 1000.01, 100, "exceeded"],
    [300, 200, 66.7, "onTrack"],
    [0.35, 0.28, 80, "warning"],
    [0, 0, 0, "onTrack"],
  ] as const) {
    const progress = calculateBudgetProgress(limit, spent);
    assert.deepEqual(
      [progress.usagePercentage, progress.status],
      [usagePercentage, status],
      `${spent} of ${limit}`,
    );
  }
  assert.equal(calculateBudgetProgress(1000, 799, 0.99).status, "onTrack");
});

test("the total of all limits is not shown as full before it is", () => {
  const overview = calculateBudgetOverview([{ categoryId: "food", amount: 1000 }], {
    actualByCategory: new Map([["food", 999.99]]),
    projectedByCategory: new Map(),
    uncategorizedActualAmount: 0,
    uncategorizedProjectedAmount: 0,
  });
  assert.equal(overview.usagePercentage, 99.9);
  assert.equal(overview.warningCount, 1);
});

test("breaks down unbudgeted expenses including recurrence-only and uncategorized entries", () => {
  const result = calculateBudgetOverview([{ categoryId: "food", amount: 100 }], {
    actualByCategory: new Map([
      ["food", 20],
      ["health", 40],
      ["refunded", -10],
    ]),
    projectedByCategory: new Map([
      ["health", 10],
      ["rent", 200],
    ]),
    uncategorizedActualAmount: 30,
    uncategorizedProjectedAmount: 5,
  });
  assert.deepEqual(result.unbudgetedItems, [
    { categoryId: "rent", committedAmount: 200 },
    { categoryId: "health", committedAmount: 50 },
    { categoryId: null, committedAmount: 35 },
  ]);
  assert.equal(result.unbudgetedCommittedAmount, 285);
});

test("returns no unbudgeted expenses for an empty month", () => {
  const result = calculateBudgetOverview([], {
    actualByCategory: new Map(),
    projectedByCategory: new Map(),
    uncategorizedActualAmount: 0,
    uncategorizedProjectedAmount: 0,
  });
  assert.deepEqual(result.unbudgetedItems, []);
  assert.equal(result.unbudgetedCommittedAmount, 0);
});

const mercadoRule = {
  id: "rule-1",
  categoryId: "food",
  amount: "1200.00",
  startPeriod: "2026-01",
  endPeriod: null,
};

test("a recurring budget applies from its start month on, and the month's own budget wins", () => {
  const adjustment = { id: "budget-1", categoryId: "food", amount: "900.00" };
  const oneOff = { id: "budget-2", categoryId: "travel", amount: "500.00" };

  assert.deepEqual(resolveBudgetLimits("2025-12", [mercadoRule], []), []);

  const [recurring] = resolveBudgetLimits("2026-11", [mercadoRule], []);
  assert.equal(recurring?.amount, 1200);
  assert.equal(recurring?.budget, null);
  assert.equal(recurring?.rule?.id, "rule-1");

  const limits = resolveBudgetLimits("2026-11", [mercadoRule], [adjustment, oneOff]);
  assert.deepEqual(
    limits.map((limit) => [limit.categoryId, limit.amount, limit.budget?.id, limit.rule?.id]),
    [
      ["food", 900, "budget-1", "rule-1"],
      ["travel", 500, "budget-2", undefined],
    ],
  );
});

test("an ended rule stops applying after its inclusive end month", () => {
  const ended = { ...mercadoRule, endPeriod: "2026-06" };
  assert.equal(resolveBudgetLimits("2026-06", [ended], []).length, 1);
  assert.equal(resolveBudgetLimits("2026-07", [ended], []).length, 0);
});

test("rules of one category never share a month", () => {
  assert.throws(
    () =>
      assertBudgetRuleFits({ categoryId: "food", startPeriod: "2026-11", endPeriod: null }, [
        mercadoRule,
      ]),
    (error) => error instanceof BudgetRuleError && error.code === "budget_rule_overlap",
  );
  const closed = { ...mercadoRule, endPeriod: "2026-10" };
  assertBudgetRuleFits({ categoryId: "food", startPeriod: "2026-11", endPeriod: null }, [closed]);
  assertBudgetRuleFits({ categoryId: "home", startPeriod: "2026-11", endPeriod: null }, [
    mercadoRule,
  ]);
  assertBudgetRuleFits(
    { categoryId: "food", startPeriod: "2026-11", endPeriod: null },
    [mercadoRule],
    ["rule-1"],
  );
});

test("changing the amount from a month on keeps earlier months and drops replaced adjustments", () => {
  const single = planBudgetRuleAmountChange({
    userId: "user",
    rule: mercadoRule,
    period: "2026-11",
    scope: "single",
    amount: 1500,
  });
  assert.deepEqual(single, {
    upsertMonthlyBudget: {
      userId: "user",
      categoryId: "food",
      period: "2026-11",
      amount: "1500.00",
    },
  });

  const future = planBudgetRuleAmountChange({
    userId: "user",
    rule: mercadoRule,
    period: "2026-11",
    scope: "future",
    amount: 1500,
  });
  assert.deepEqual(future.updateRule, { id: "rule-1", endPeriod: "2026-10" });
  assert.deepEqual(future.insertRule, {
    userId: "user",
    categoryId: "food",
    amount: "1500.00",
    startPeriod: "2026-11",
    endPeriod: null,
  });
  assert.deepEqual(future.removeAdjustments, {
    categoryId: "food",
    fromPeriod: "2026-11",
    toPeriod: null,
  });

  const fromStart = planBudgetRuleAmountChange({
    userId: "user",
    rule: mercadoRule,
    period: "2026-01",
    scope: "future",
    amount: 1500,
  });
  assert.deepEqual(fromStart.updateRule, { id: "rule-1", amount: "1500.00" });
  assert.equal(fromStart.insertRule, undefined);

  assert.throws(
    () =>
      planBudgetRuleAmountChange({
        userId: "user",
        rule: mercadoRule,
        period: "2025-12",
        scope: "future",
        amount: 1500,
      }),
    (error) => error instanceof BudgetRuleError && error.code === "budget_rule_period_outside",
  );
});

test("stopping ends the rule before the month, or removes it when it starts there", () => {
  assert.deepEqual(planBudgetRuleStop(mercadoRule, "2026-11"), {
    updateRule: { id: "rule-1", endPeriod: "2026-10" },
    removeAdjustments: { categoryId: "food", fromPeriod: "2026-11", toPeriod: null },
  });
  assert.equal(planBudgetRuleStop(mercadoRule, "2026-01").deleteRuleId, "rule-1");
});

test("parent category budget includes direct and subcategory actual and projected spending", () => {
  const categories = [
    { id: "health", parentId: null },
    { id: "wellness", parentId: "health" },
    { id: "pharmacy", parentId: "health" },
    { id: "leisure", parentId: null },
  ];
  const result = calculateBudgetOverview(
    [{ categoryId: "health", amount: 500 }],
    {
      actualByCategory: new Map([
        ["health", 100.1],
        ["wellness", 150.2],
        ["pharmacy", 49.7],
        ["leisure", 80],
      ]),
      projectedByCategory: new Map([["wellness", 50]]),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
    categories,
  );

  const health = result.progressByCategory.get("health");
  assert.deepEqual(health, {
    actualSpentAmount: 300,
    projectedAmount: 50,
    committedAmount: 350,
    remainingAmount: 150,
    exceededAmount: 0,
    usagePercentage: 70,
    status: "onTrack",
  });
  assert.equal(result.allocatedAmount, 500);
  assert.equal(result.actualSpentAmount, 300);
  assert.equal(result.projectedAmount, 50);
  assert.equal(result.committedAmount, 350);
  assert.equal(result.availableAmount, 150);
  assert.equal(result.exceededAmount, 0);
  assert.equal(result.usagePercentage, 70);
  // Subcategories covered by the parent budget do not appear as unbudgeted.
  assert.deepEqual(result.unbudgetedItems, [{ categoryId: "leisure", committedAmount: 80 }]);
  assert.equal(result.unbudgetedCommittedAmount, 80);
});

test("parent and subcategory budgets coexist without double-counting summary totals", () => {
  const categories = [
    { id: "health", parentId: null },
    { id: "wellness", parentId: "health" },
    { id: "pharmacy", parentId: "health" },
  ];
  const result = calculateBudgetOverview(
    [
      { categoryId: "health", amount: 500 },
      { categoryId: "wellness", amount: 180 },
    ],
    {
      actualByCategory: new Map([
        ["health", 100],
        ["wellness", 150],
        ["pharmacy", 50],
      ]),
      projectedByCategory: new Map([["wellness", 50]]),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
    categories,
  );

  assert.deepEqual(result.progressByCategory.get("health"), {
    actualSpentAmount: 300,
    projectedAmount: 50,
    committedAmount: 350,
    remainingAmount: 150,
    exceededAmount: 0,
    usagePercentage: 70,
    status: "onTrack",
  });
  assert.deepEqual(result.progressByCategory.get("wellness"), {
    actualSpentAmount: 150,
    projectedAmount: 50,
    committedAmount: 200,
    remainingAmount: 0,
    exceededAmount: 20,
    usagePercentage: 111.1,
    status: "exceeded",
  });
  // Summary totals count only top-level budgeted categories so neither limit nor spending doubles.
  assert.equal(result.allocatedAmount, 500);
  assert.equal(result.actualSpentAmount, 300);
  assert.equal(result.projectedAmount, 50);
  assert.equal(result.committedAmount, 350);
  assert.equal(result.availableAmount, 150);
  assert.equal(result.exceededAmount, 0);
  assert.equal(result.usagePercentage, 70);
  // Exceeded sub-limit still triggers warning count.
  assert.equal(result.warningCount, 1);
  assert.deepEqual(result.unbudgetedItems, []);
  assert.equal(result.unbudgetedCommittedAmount, 0);
});

test("subcategory-only budget counts in totals and leaves parent and sibling spending unbudgeted", () => {
  const categories = [
    { id: "health", parentId: null },
    { id: "wellness", parentId: "health" },
    { id: "pharmacy", parentId: "health" },
  ];
  const result = calculateBudgetOverview(
    [{ categoryId: "wellness", amount: 200 }],
    {
      actualByCategory: new Map([
        ["health", 80],
        ["wellness", 120],
        ["pharmacy", 40],
      ]),
      projectedByCategory: new Map(),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
    categories,
  );

  assert.equal(result.allocatedAmount, 200);
  assert.equal(result.committedAmount, 120);
  assert.equal(result.availableAmount, 80);
  assert.deepEqual(result.unbudgetedItems, [
    { categoryId: "health", committedAmount: 80 },
    { categoryId: "pharmacy", committedAmount: 40 },
  ]);
  assert.equal(result.unbudgetedCommittedAmount, 120);
});

test("parent budget nets refunds across parent and subcategories and clamps below zero", () => {
  const categories = [
    { id: "health", parentId: null },
    { id: "wellness", parentId: "health" },
  ];
  const netted = calculateBudgetOverview(
    [{ categoryId: "health", amount: 200 }],
    {
      actualByCategory: new Map([
        ["health", -30],
        ["wellness", 100],
      ]),
      projectedByCategory: new Map(),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
    categories,
  );
  assert.equal(netted.progressByCategory.get("health")?.actualSpentAmount, 70);
  assert.equal(netted.committedAmount, 70);

  const clamped = calculateBudgetOverview(
    [{ categoryId: "health", amount: 200 }],
    {
      actualByCategory: new Map([
        ["health", -150],
        ["wellness", 100],
      ]),
      projectedByCategory: new Map(),
      uncategorizedActualAmount: 0,
      uncategorizedProjectedAmount: 0,
    },
    categories,
  );
  assert.equal(clamped.progressByCategory.get("health")?.actualSpentAmount, 0);
});

test("pending unrecorded debt agreement installments project into budgets and roll up to parent categories", () => {
  const categories = [
    { id: "health", parentId: null },
    { id: "wellness", parentId: "health" },
  ];
  const beforePaymentSpending = calculateBudgetSpending([], [], "2026-12", "2026-12-01", [
    { categoryId: "wellness", recordedAsExpense: false, amount: "1787.83", dueDate: "2026-12-05" },
    // Already recorded as expense: never counted again in budgets.
    { categoryId: "wellness", recordedAsExpense: true, amount: "900.00", dueDate: "2026-12-10" },
    // Different period: ignored for 2026-12.
    { categoryId: "wellness", recordedAsExpense: false, amount: "1739.75", dueDate: "2027-01-05" },
  ]);
  const beforeOverview = calculateBudgetOverview(
    [{ categoryId: "health", amount: 2000 }],
    beforePaymentSpending,
    categories,
  );
  assert.equal(beforeOverview.actualSpentAmount, 0);
  assert.equal(beforeOverview.projectedAmount, 1787.83);
  assert.equal(beforeOverview.committedAmount, 1787.83);
  assert.equal(beforeOverview.availableAmount, 212.17);

  // After paying the unrecorded installment, it shifts from projected to actual with zero jump.
  const afterPaymentSpending = calculateBudgetSpending(
    [
      { categoryId: "wellness", origin: "debtPayment", type: "expense", amount: "-1787.83" },
      { categoryId: "wellness", origin: "recordedDebtPayment", type: "expense", amount: "-900.00" },
    ],
    [],
    "2026-12",
    "2026-12-31",
    [],
  );
  const afterOverview = calculateBudgetOverview(
    [{ categoryId: "health", amount: 2000 }],
    afterPaymentSpending,
    categories,
  );
  assert.equal(afterOverview.actualSpentAmount, 1787.83);
  assert.equal(afterOverview.projectedAmount, 0);
  assert.equal(afterOverview.committedAmount, 1787.83);
  assert.equal(afterOverview.availableAmount, 212.17);
});

test("posted recurring occurrences count as spent and the others stay projected", () => {
  const rule: BudgetRecurringRule = {
    categoryId: "mercado",
    type: "expense",
    amount: "-50.00",
    anchorDate: "2026-09-10",
    startDate: "2026-09-10",
    endDate: null,
    frequency: "monthly",
    paymentMethod: "pix",
    dueDate: null,
    card: null,
    status: "active",
    isSettled: false,
  };
  const card = { closingDay: 25, dueDay: 28 };
  const spending = calculateBudgetSpending(
    [],
    [
      {
        ...rule,
        occurrenceOverrides: { "2026-09-10": { isSettled: true, amount: "-55.00" } },
      },
      rule,
      { ...rule, categoryId: null, paymentMethod: "credit_card", card, isSettled: null },
      {
        ...rule,
        categoryId: null,
        amount: "-20.00",
        paymentMethod: "credit_card",
        card,
        isSettled: null,
        anchorDate: "2026-09-20",
        startDate: "2026-09-20",
      },
    ],
    "2026-09",
    "2026-09-15",
  );

  assert.equal(spending.actualByCategory.get("mercado"), 55);
  assert.equal(spending.projectedByCategory.get("mercado"), 50);
  assert.equal(spending.uncategorizedActualAmount, 50);
  assert.equal(spending.uncategorizedProjectedAmount, 20);
});

test("accounts left out of the total balance never reach budgets", () => {
  const rule: BudgetRecurringRule = {
    categoryId: "mercado",
    type: "expense",
    amount: "-50.00",
    anchorDate: "2026-09-10",
    startDate: "2026-09-10",
    endDate: null,
    frequency: "monthly",
    paymentMethod: "pix",
    dueDate: null,
    card: null,
    status: "active",
  };
  const entry = {
    categoryId: "mercado",
    origin: "regular" as const,
    type: "expense" as const,
    amount: "-100.00",
  };
  const spending = calculateBudgetSpending(
    [entry, { ...entry, excludeFromBalance: true }],
    [
      { ...rule, excludeFromBalance: true },
      // Settled on a visible account, although the series belongs to a hidden one.
      {
        ...rule,
        excludeFromBalance: true,
        occurrenceOverrides: { "2026-09-10": { isSettled: true } },
        occurrenceAccountExclusions: { "2026-09-10": false },
      },
    ],
    "2026-09",
    "2026-09-15",
  );
  assert.equal(spending.actualByCategory.get("mercado"), 150);
  assert.equal(spending.projectedByCategory.get("mercado"), undefined);
});
