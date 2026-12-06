import { toCents } from "./money";
import {
  calculateExpenseImpact,
  isExpenseReduction,
  type PaymentMethod,
  settlesCountedSpending,
  type TransactionCondition,
  type TransactionOrigin,
  type TransactionType,
} from "./transactions";

export const dashboardWidgetIds = [
  "attention",
  "accounts",
  "invoices",
  "bills",
  "payment-status",
  "recurring-expenses",
  "installments",
  "inbox",
  "person-settlements",
  "budgets",
  "goals",
  "budget-rule",
  "commitments",
  "income-expense-balance",
  "expense-categories",
  "category-trends",
  "income-categories",
  "category-transactions",
  "people",
  "payment-conditions",
  "payment-methods",
  "notes",
] as const;

const previousDefaultDashboardWidgetOrder = [
  "accounts",
  "invoices",
  "bills",
  "payment-status",
  "inbox",
  "external-expenses",
  "income-expense-balance",
  "budgets",
  "category-trends",
  "expense-categories",
  "income-categories",
  "category-transactions",
  "people",
  "payment-conditions",
  "payment-methods",
  "installments",
  "recurring-expenses",
  "notes",
] as const;

export type DashboardWidgetId = (typeof dashboardWidgetIds)[number];

export type DashboardWidgetPreferences = {
  hidden: DashboardWidgetId[];
  order: DashboardWidgetId[];
};

/** Widgets that take part in the sortable grid layout; "attention" is a band fixed above it. */
const layoutWidgetIds = dashboardWidgetIds.filter((id) => id !== "attention");
const dashboardWidgetIdSet = new Set<string>(dashboardWidgetIds);
const legacyDashboardWidgetIds: Readonly<Record<string, DashboardWidgetId>> = {
  "external-expenses": "person-settlements",
};

export function createDefaultDashboardWidgetPreferences(): DashboardWidgetPreferences {
  return { hidden: [], order: [...dashboardWidgetIds] };
}

export function normalizeDashboardWidgetPreferences(
  preferences?: { hidden: string[]; order: string[] } | null,
): DashboardWidgetPreferences {
  if (!preferences) return createDefaultDashboardWidgetPreferences();

  const savedOrder = preferences.order.filter((widgetId) => widgetId !== "attention");
  const recentDefaultOrder = [
    "accounts",
    "payment-status",
    "invoices",
    "bills",
    ...layoutWidgetIds.slice(4),
  ];
  const previousWidgetIds = layoutWidgetIds.filter((id) => id !== "goals");
  const previousBeforeBudgetRuleWidgetIds = layoutWidgetIds.filter((id) => id !== "budget-rule");
  const previousBeforeBothWidgetIds = layoutWidgetIds.filter(
    (id) => id !== "goals" && id !== "budget-rule",
  );
  const previousRecentDefaultOrder = [
    "accounts",
    "payment-status",
    "invoices",
    "bills",
    ...previousWidgetIds.slice(4),
  ];
  const previousBeforeBudgetRuleRecentDefaultOrder = [
    "accounts",
    "payment-status",
    "invoices",
    "bills",
    ...previousBeforeBudgetRuleWidgetIds.slice(4),
  ];
  const migratedPreferenceOrder = savedOrder.map(
    (widgetId) => legacyDashboardWidgetIds[widgetId] ?? widgetId,
  );
  const wasPreviousDefaultOrder =
    savedOrder.length === previousDefaultDashboardWidgetOrder.length &&
    savedOrder.every((id, index) => id === previousDefaultDashboardWidgetOrder[index]);
  const wasRecentDefaultOrder =
    matchesWidgetOrder(migratedPreferenceOrder, recentDefaultOrder) ||
    matchesWidgetOrder(migratedPreferenceOrder, previousRecentDefaultOrder) ||
    matchesWidgetOrder(migratedPreferenceOrder, previousBeforeBudgetRuleRecentDefaultOrder);
  const wasCanonicalDefaultOrder =
    matchesWidgetOrder(savedOrder, layoutWidgetIds) ||
    matchesWidgetOrder(savedOrder, previousWidgetIds) ||
    matchesWidgetOrder(savedOrder, previousBeforeBudgetRuleWidgetIds) ||
    matchesWidgetOrder(savedOrder, previousBeforeBothWidgetIds);
  const uxFirst = ["payment-status", "inbox", "bills", "invoices"];
  const uxDefaultOrder = [...uxFirst, ...layoutWidgetIds.filter((id) => !uxFirst.includes(id))];
  const previousUxDefaultOrder = [
    ...uxFirst,
    ...previousWidgetIds.filter((id) => !uxFirst.includes(id)),
  ];
  const previousBeforeBudgetRuleUxDefaultOrder = [
    ...uxFirst,
    ...previousBeforeBudgetRuleWidgetIds.filter((id) => !uxFirst.includes(id)),
  ];
  const wasUxDefaultOrder =
    matchesWidgetOrder(savedOrder, uxDefaultOrder) ||
    matchesWidgetOrder(savedOrder, previousUxDefaultOrder) ||
    matchesWidgetOrder(savedOrder, previousBeforeBudgetRuleUxDefaultOrder);
  const wasDefaultOrder =
    wasPreviousDefaultOrder ||
    wasRecentDefaultOrder ||
    wasCanonicalDefaultOrder ||
    wasUxDefaultOrder;
  const order = wasDefaultOrder
    ? createDefaultDashboardWidgetPreferences().order
    : uniqueDashboardWidgetIds(savedOrder);
  if (!order.includes("goals")) {
    const budgetsIndex = order.indexOf("budgets");
    order.splice(budgetsIndex < 0 ? order.length : budgetsIndex + 1, 0, "goals");
  }
  for (const widgetId of layoutWidgetIds) {
    if (!order.includes(widgetId)) order.push(widgetId);
  }
  if (!order.includes("attention")) order.unshift("attention");

  return {
    order,
    hidden: uniqueDashboardWidgetIds(preferences.hidden),
  };
}

function matchesWidgetOrder(order: readonly string[], expected: readonly string[]) {
  return order.length === expected.length && order.every((id, index) => id === expected[index]);
}

function uniqueDashboardWidgetIds(widgetIds: string[]): DashboardWidgetId[] {
  return [
    ...new Set(widgetIds.map((widgetId) => legacyDashboardWidgetIds[widgetId] ?? widgetId)),
  ].filter((widgetId): widgetId is DashboardWidgetId => dashboardWidgetIdSet.has(widgetId));
}

export type DashboardMetricTrend = "down" | "flat" | "up";

export type DashboardMetricChange =
  | { kind: "amount"; value: number }
  | { kind: "percent"; value: number };

export type DashboardMetricComparison = {
  change: DashboardMetricChange;
  trend: DashboardMetricTrend;
};

const maximumMetricChangePercent = 999;

/**
 * Compares a monthly metric with the previous month. A percentage is only meaningful against a
 * positive base; when the previous value is zero or negative, or the sign flips, the change is
 * expressed as an amount so a move from -223 to 0 is not reported as +100%. Changes that round to
 * zero are flat, never "-0%".
 */
export function compareDashboardMetric(
  current: number,
  previous: number,
): DashboardMetricComparison {
  const currentCents = toCents(current);
  const previousCents = toCents(previous);
  const differenceCents = currentCents - previousCents;
  const crossesZero = Math.sign(currentCents) * Math.sign(previousCents) < 0;

  if (previousCents <= 0 || crossesZero) {
    return {
      change: { kind: "amount", value: differenceCents / 100 },
      trend: trendOf(differenceCents),
    };
  }

  const percent = Math.round((differenceCents / previousCents) * 100);
  const boundedPercent = Math.max(
    -maximumMetricChangePercent,
    Math.min(maximumMetricChangePercent, percent),
  );

  return {
    change: { kind: "percent", value: boundedPercent === 0 ? 0 : boundedPercent },
    trend: trendOf(boundedPercent),
  };
}

function trendOf(change: number): DashboardMetricTrend {
  if (change > 0) return "up";
  if (change < 0) return "down";
  return "flat";
}

export type DashboardMetricEntry = {
  accountId: string | null;
  amount: number;
  cardId: string | null;
  excludeFromBalance: boolean;
  forecastAmount: number;
  forecastPeriod: string | null;
  /** True for pending cash obligations not yet bound to an account (e.g. debt agreement installments). */
  impactsProjectedCash?: boolean;
  origin: DashboardTransactionOrigin;
  period: string;
  personRole: "admin" | "external";
  type: TransactionType;
};

export type DashboardTransactionOrigin = TransactionOrigin;

export type DashboardInvoicePaymentAllocation = {
  amount: number;
  cardId: string;
  period: string;
};

export type DashboardMetricPair = {
  current: number;
  hasPreviousData: boolean;
  previous: number;
};

export type DashboardMetrics = {
  balance: DashboardMetricPair;
  expenses: DashboardMetricPair;
  income: DashboardMetricPair;
  projected: DashboardMetricPair;
};

export type DashboardHistoryEntry = {
  balance: number;
  expenses: number;
  income: number;
  period: string;
};

export type DashboardPaymentStatusEntry = {
  adminAmount: number | null;
  isSettled: boolean;
  origin: DashboardTransactionOrigin;
  period: string;
  type: TransactionType;
};

export type DashboardPaymentStatusCategory = {
  confirmed: number;
  pending: number;
  total: number;
};

export type DashboardPaymentStatus = {
  expenses: DashboardPaymentStatusCategory;
  income: DashboardPaymentStatusCategory;
};

export type DashboardExpenseDistributionEntry = {
  amount: number;
  condition: TransactionCondition;
  origin: DashboardTransactionOrigin;
  paymentMethod: PaymentMethod;
  period: string;
  personRole: "admin" | "external";
  type: TransactionType;
};

export type DashboardExpenseDistributionItem<T extends string> = {
  amount: number;
  count: number;
  key: T;
  percentage: number;
};

export type DashboardExpenseDistribution = {
  conditions: DashboardExpenseDistributionItem<TransactionCondition>[];
  paymentMethods: DashboardExpenseDistributionItem<PaymentMethod>[];
  totalAmount: number;
  transactionCount: number;
};

export type DashboardCategoryBreakdownEntry = {
  categoryParentId?: string | null;
  categoryParentName?: string | null;
  categoryParentIcon?: string | null;
  amount: number;
  categoryId: string;
  categoryIcon: string | null;
  categoryName: string;
  origin: DashboardTransactionOrigin;
  period: string;
  personRole: "admin" | "external";
  type: TransactionType;
};

export type DashboardCategoryBreakdownItem = {
  amount: number;
  categoryId: string;
  categoryIcon: string | null;
  categoryName: string;
  count: number;
  percentage: number;
  previousAmount: number;
};

export type DashboardCategoryBreakdown = {
  expenses: DashboardCategoryBreakdownItem[];
  expensesTotal: number;
  income: DashboardCategoryBreakdownItem[];
  incomeTotal: number;
};

export type DashboardPersonExpenseEntry = {
  amount: number;
  excludeFromBalance: boolean;
  origin: DashboardTransactionOrigin;
  period: string;
  personAvatarUrl: string | null;
  personId: string;
  personName: string;
  personRole: "admin" | "external";
  personStatus: "active" | "inactive";
  type: TransactionType;
};

export type DashboardPersonExpenseItem = {
  amount: number;
  count: number;
  percentage: number;
  personAvatarUrl: string | null;
  personId: string;
  personName: string;
  personRole: "admin" | "external";
  personStatus: "active" | "inactive";
  previousAmount: number;
};

export type DashboardPeopleExpenses = {
  items: DashboardPersonExpenseItem[];
  totalAmount: number;
};

type DashboardPeriodCalculation = {
  balanceCents: number;
  expenseCents: number;
  incomeCents: number;
};

export function applyInvoicePaymentsToDashboardForecast(
  entries: DashboardMetricEntry[],
  payments: DashboardInvoicePaymentAllocation[],
): DashboardMetricEntry[] {
  const remainingPaidCentsByInvoice = new Map<string, number>();
  for (const payment of payments) {
    const key = `${payment.cardId}:${payment.period}`;
    remainingPaidCentsByInvoice.set(
      key,
      (remainingPaidCentsByInvoice.get(key) ?? 0) + toCents(payment.amount),
    );
  }

  return entries.map((entry) => {
    if (
      !entry.cardId ||
      !entry.forecastPeriod ||
      entry.forecastAmount >= 0 ||
      !contributesToProjected(entry)
    ) {
      return entry;
    }

    const key = `${entry.cardId}:${entry.forecastPeriod}`;
    const paidCents = remainingPaidCentsByInvoice.get(key) ?? 0;
    const forecastCents = toCents(entry.forecastAmount);
    const offsetCents = Math.min(Math.abs(forecastCents), paidCents);
    remainingPaidCentsByInvoice.set(key, paidCents - offsetCents);

    return { ...entry, forecastAmount: (forecastCents + offsetCents) / 100 };
  });
}

function contributesToProjected(entry: DashboardMetricEntry) {
  if (entry.impactsProjectedCash) {
    return (
      entry.personRole === "admin" && !entry.excludeFromBalance && entry.forecastPeriod !== null
    );
  }
  return (
    entry.personRole === "admin" &&
    entry.accountId !== null &&
    !entry.excludeFromBalance &&
    entry.forecastPeriod !== null &&
    !settlesCountedSpending(entry.origin) &&
    entry.origin !== "personSettlement"
  );
}

function calculatePeriod(entries: DashboardMetricEntry[], period: string) {
  let incomeCents = 0;
  let grossExpenseCents = 0;
  let expenseReductionCents = 0;
  let transferAdjustmentCents = 0;

  for (const entry of entries) {
    if (entry.period !== period) continue;

    if (
      entry.personRole !== "admin" ||
      settlesCountedSpending(entry.origin) ||
      entry.origin === "personSettlement" ||
      entry.excludeFromBalance
    ) {
      continue;
    }

    const amountCents = toCents(entry.amount);

    if (entry.type === "transfer") {
      transferAdjustmentCents += amountCents;
      continue;
    }

    if (entry.origin === "accountBalanceAdjustment") continue;

    if (isExpenseReduction(entry)) {
      expenseReductionCents += Math.abs(amountCents);
      continue;
    }

    if (entry.type === "income") incomeCents += Math.abs(amountCents);
    if (entry.type === "expense") grossExpenseCents += Math.abs(amountCents);
  }

  const expenseCents = Math.max(0, grossExpenseCents - expenseReductionCents);
  const balanceCents =
    incomeCents - grossExpenseCents + expenseReductionCents + transferAdjustmentCents;

  return {
    balanceCents,
    expenseCents,
    incomeCents,
  };
}

function hasPeriodData(
  entries: DashboardMetricEntry[],
  period: string,
  metric: "balance" | "expenses" | "income" | "projected",
) {
  return entries.some((entry) => {
    if (metric === "projected") {
      return (
        entry.forecastPeriod !== null &&
        entry.forecastPeriod <= period &&
        contributesToProjected(entry) &&
        Math.abs(toCents(entry.forecastAmount)) > 0
      );
    }

    if (
      entry.excludeFromBalance ||
      entry.period !== period ||
      entry.personRole !== "admin" ||
      settlesCountedSpending(entry.origin) ||
      entry.origin === "personSettlement" ||
      Math.abs(toCents(entry.amount)) === 0
    ) {
      return false;
    }

    if (entry.origin === "accountBalanceAdjustment") return false;
    if (metric === "balance") return true;
    if (metric === "expenses") return entry.type === "expense" || isExpenseReduction(entry);
    return entry.type === "income" && !isExpenseReduction(entry);
  });
}

export function calculatePeriodSummary(entries: DashboardMetricEntry[], period: string) {
  const calculation: DashboardPeriodCalculation = calculatePeriod(entries, period);
  return {
    balance: calculation.balanceCents / 100,
    expenses: calculation.expenseCents / 100,
    income: calculation.incomeCents / 100,
  };
}

function calculateProjectedBalance(
  entries: DashboardMetricEntry[],
  period: string,
  accountBalance: number,
) {
  const pendingCents = entries.reduce((total, entry) => {
    if (
      !contributesToProjected(entry) ||
      entry.forecastPeriod === null ||
      entry.forecastPeriod > period
    ) {
      return total;
    }

    return total + toCents(entry.forecastAmount);
  }, 0);

  return (toCents(accountBalance) + pendingCents) / 100;
}

export function calculateDashboardMetrics(input: {
  currentAccountBalance: number;
  currentPeriod: string;
  entries: DashboardMetricEntry[];
  previousAccountBalance: number;
  previousPeriod: string;
}): DashboardMetrics {
  const current = calculatePeriodSummary(input.entries, input.currentPeriod);
  const previous = calculatePeriodSummary(input.entries, input.previousPeriod);

  return {
    income: {
      current: current.income,
      hasPreviousData: hasPeriodData(input.entries, input.previousPeriod, "income"),
      previous: previous.income,
    },
    expenses: {
      current: current.expenses,
      hasPreviousData: hasPeriodData(input.entries, input.previousPeriod, "expenses"),
      previous: previous.expenses,
    },
    balance: {
      current: current.balance,
      hasPreviousData: hasPeriodData(input.entries, input.previousPeriod, "balance"),
      previous: previous.balance,
    },
    projected: {
      current: calculateProjectedBalance(
        input.entries,
        input.currentPeriod,
        input.currentAccountBalance,
      ),
      hasPreviousData:
        Math.abs(toCents(input.previousAccountBalance)) > 0 ||
        hasPeriodData(input.entries, input.previousPeriod, "projected"),
      previous: calculateProjectedBalance(
        input.entries,
        input.previousPeriod,
        input.previousAccountBalance,
      ),
    },
  };
}

export function calculateDashboardHistory(
  entries: DashboardMetricEntry[],
  periods: string[],
): DashboardHistoryEntry[] {
  return periods.map((period) => ({ period, ...calculatePeriodSummary(entries, period) }));
}

export function calculateDashboardPaymentStatus(
  entries: DashboardPaymentStatusEntry[],
  period: string,
): DashboardPaymentStatus {
  const cents = {
    income: { confirmed: 0, pending: 0 },
    expenses: { confirmed: 0, pending: 0 },
  };

  for (const entry of entries) {
    if (
      entry.period !== period ||
      entry.adminAmount === null ||
      entry.type === "transfer" ||
      settlesCountedSpending(entry.origin) ||
      entry.origin === "accountBalanceAdjustment" ||
      entry.origin === "personSettlement"
    ) {
      continue;
    }

    const status = entry.isSettled ? "confirmed" : "pending";
    const amountCents = Math.abs(toCents(entry.adminAmount));

    if (isExpenseReduction({ ...entry, amount: entry.adminAmount })) {
      cents.expenses[status] -= amountCents;
      continue;
    }

    if (entry.type === "income") cents.income[status] += amountCents;
    if (entry.type === "expense") cents.expenses[status] += amountCents;
  }

  function category(values: { confirmed: number; pending: number }) {
    const totalCents = Math.max(0, values.confirmed + values.pending);
    const confirmed =
      values.confirmed < 0
        ? 0
        : values.pending < 0
          ? Math.max(0, values.confirmed + values.pending)
          : values.confirmed;
    const pending = totalCents - confirmed;
    return {
      confirmed: confirmed / 100,
      pending: pending / 100,
      total: totalCents / 100,
    };
  }

  return {
    income: category(cents.income),
    expenses: category(cents.expenses),
  };
}

export function calculateDashboardExpenseDistribution(
  entries: DashboardExpenseDistributionEntry[],
  period: string,
): DashboardExpenseDistribution {
  const included = entries.filter(
    (entry) =>
      entry.period === period &&
      entry.personRole === "admin" &&
      !settlesCountedSpending(entry.origin) &&
      entry.origin !== "accountBalanceAdjustment" &&
      entry.origin !== "personSettlement" &&
      calculateExpenseImpact(entry) !== 0,
  );
  const totalCents = Math.max(
    0,
    included.reduce((total, entry) => total + toCents(calculateExpenseImpact(entry)), 0),
  );

  return {
    totalAmount: totalCents / 100,
    transactionCount: included.length,
    conditions: groupExpenseDistribution(included, "condition", totalCents),
    paymentMethods: groupExpenseDistribution(included, "paymentMethod", totalCents),
  };
}

export function calculateDashboardCategoryBreakdown(
  entries: DashboardCategoryBreakdownEntry[],
  period: string,
  previousPeriod: string,
): DashboardCategoryBreakdown {
  const income = groupCategoryBreakdown(entries, "income", period, previousPeriod);
  const expenses = groupCategoryBreakdown(entries, "expense", period, previousPeriod);

  return {
    income: income.items,
    incomeTotal: income.total,
    expenses: expenses.items,
    expensesTotal: expenses.total,
  };
}

export function calculateDashboardPeopleExpenses(
  entries: DashboardPersonExpenseEntry[],
  period: string,
  previousPeriod: string,
): DashboardPeopleExpenses {
  const people = new Map<
    string,
    {
      amountCents: number;
      count: number;
      personAvatarUrl: string | null;
      personName: string;
      personRole: "admin" | "external";
      personStatus: "active" | "inactive";
      previousAmountCents: number;
    }
  >();

  for (const entry of entries) {
    if (
      entry.excludeFromBalance ||
      settlesCountedSpending(entry.origin) ||
      entry.origin === "accountBalanceAdjustment" ||
      entry.origin === "personSettlement" ||
      (entry.period !== period && entry.period !== previousPeriod)
    ) {
      continue;
    }

    const isReduction = isExpenseReduction(entry);
    if (!isReduction && entry.type !== "expense") continue;

    const person = people.get(entry.personId) ?? {
      amountCents: 0,
      count: 0,
      personAvatarUrl: entry.personAvatarUrl,
      personName: entry.personName,
      personRole: entry.personRole,
      personStatus: entry.personStatus,
      previousAmountCents: 0,
    };
    const amountCents = Math.abs(toCents(entry.amount)) * (isReduction ? -1 : 1);

    if (entry.period === period) {
      person.amountCents += amountCents;
      person.count += 1;
    } else {
      person.previousAmountCents += amountCents;
    }
    people.set(entry.personId, person);
  }

  const totalCents = [...people.values()].reduce(
    (total, person) => total + Math.max(0, person.amountCents),
    0,
  );
  const items = [...people]
    .filter(([, person]) => person.amountCents > 0)
    .map(([personId, person]) => ({
      personId,
      personName: person.personName,
      personAvatarUrl: person.personAvatarUrl,
      personRole: person.personRole,
      personStatus: person.personStatus,
      amount: person.amountCents / 100,
      previousAmount: Math.max(0, person.previousAmountCents) / 100,
      count: person.count,
      percentage: Math.round((person.amountCents / totalCents) * 1_000) / 10,
    }))
    .sort(
      (left, right) =>
        right.amount - left.amount || left.personName.localeCompare(right.personName),
    );

  return { items, totalAmount: totalCents / 100 };
}

function groupCategoryBreakdown(
  entries: DashboardCategoryBreakdownEntry[],
  type: "income" | "expense",
  period: string,
  previousPeriod: string,
) {
  const groups = new Map<
    string,
    {
      amountCents: number;
      categoryIcon: string | null;
      categoryName: string;
      count: number;
      previousAmountCents: number;
    }
  >();

  for (const entry of entries) {
    if (
      entry.personRole !== "admin" ||
      entry.type === "transfer" ||
      settlesCountedSpending(entry.origin) ||
      entry.origin === "accountBalanceAdjustment" ||
      entry.origin === "personSettlement" ||
      (entry.period !== period && entry.period !== previousPeriod)
    ) {
      continue;
    }

    const expenseImpact = calculateExpenseImpact(entry);
    if (
      type === "expense"
        ? expenseImpact === 0
        : entry.type !== "income" || isExpenseReduction(entry)
    ) {
      continue;
    }

    const groupId = entry.categoryParentId ?? entry.categoryId;
    const group = groups.get(groupId) ?? {
      amountCents: 0,
      categoryIcon: entry.categoryParentId
        ? (entry.categoryParentIcon ?? entry.categoryIcon)
        : entry.categoryIcon,
      categoryName: entry.categoryParentName ?? entry.categoryName,
      count: 0,
      previousAmountCents: 0,
    };
    const amountCents =
      type === "expense" ? toCents(expenseImpact) : Math.abs(toCents(entry.amount));

    if (entry.period === period) {
      group.amountCents += amountCents;
      group.count += 1;
    } else {
      group.previousAmountCents += amountCents;
    }
    groups.set(groupId, group);
  }

  const rawTotalCents = [...groups.values()].reduce((total, group) => total + group.amountCents, 0);
  const totalCents = Math.max(0, rawTotalCents);
  const positiveGroups = [...groups].filter(([, group]) => group.amountCents > 0);
  const resolvedAmounts = resolvePositiveGroupCents(
    positiveGroups.map(([, group]) => group.amountCents),
    totalCents,
  );
  const items = positiveGroups
    .flatMap(([categoryId, group], index) => {
      const amountCents = resolvedAmounts[index] ?? 0;
      if (amountCents <= 0) return [];
      return [
        {
          categoryId,
          categoryName: group.categoryName,
          categoryIcon: group.categoryIcon,
          amount: amountCents / 100,
          previousAmount: group.previousAmountCents / 100,
          count: group.count,
          percentage: totalCents > 0 ? Math.round((amountCents / totalCents) * 1_000) / 10 : 0,
        },
      ];
    })
    .sort(
      (left, right) =>
        right.amount - left.amount || left.categoryName.localeCompare(right.categoryName),
    );

  return { items, total: totalCents / 100 };
}

function groupExpenseDistribution<
  Field extends "condition" | "paymentMethod",
  Key extends DashboardExpenseDistributionEntry[Field],
>(
  entries: DashboardExpenseDistributionEntry[],
  field: Field,
  totalCents: number,
): DashboardExpenseDistributionItem<Key>[] {
  const groups = new Map<Key, { amountCents: number; count: number }>();

  for (const entry of entries) {
    const key = entry[field] as Key;
    const group = groups.get(key) ?? { amountCents: 0, count: 0 };
    group.amountCents += toCents(calculateExpenseImpact(entry));
    group.count += 1;
    groups.set(key, group);
  }

  const positiveGroups = [...groups].filter(([, group]) => group.amountCents > 0);
  const resolvedAmounts = resolvePositiveGroupCents(
    positiveGroups.map(([, group]) => group.amountCents),
    totalCents,
  );
  return positiveGroups
    .flatMap(([key, group], index) => {
      const amountCents = resolvedAmounts[index] ?? 0;
      if (amountCents <= 0) return [];
      return [
        {
          key,
          amount: amountCents / 100,
          count: group.count,
          percentage: totalCents > 0 ? Math.round((amountCents / totalCents) * 1_000) / 10 : 0,
        },
      ];
    })
    .sort(
      (left, right) =>
        right.amount - left.amount || right.count - left.count || left.key.localeCompare(right.key),
    );
}

function resolvePositiveGroupCents(
  positiveAmountsCents: readonly number[],
  targetTotalCents: number,
) {
  if (targetTotalCents <= 0 || positiveAmountsCents.length === 0) {
    return positiveAmountsCents.map(() => 0);
  }
  const positiveSumCents = positiveAmountsCents.reduce((sum, value) => sum + value, 0);
  if (positiveSumCents <= targetTotalCents) return [...positiveAmountsCents];

  const quotas = positiveAmountsCents.map((weight, index) => {
    const numerator = BigInt(targetTotalCents) * BigInt(weight);
    const denominator = BigInt(positiveSumCents);
    return {
      index,
      floor: Number(numerator / denominator),
      remainder: numerator % denominator,
    };
  });
  let remaining = targetTotalCents - quotas.reduce((sum, item) => sum + item.floor, 0);
  const order = [...quotas].sort((left, right) =>
    left.remainder === right.remainder
      ? left.index - right.index
      : right.remainder > left.remainder
        ? 1
        : -1,
  );
  const result = quotas.map((item) => item.floor);
  for (const item of order) {
    if (remaining <= 0) break;
    result[item.index] = (result[item.index] ?? 0) + 1;
    remaining -= 1;
  }
  return result;
}

export const dashboardAttentionKinds = ["invoice", "bill", "task", "budget", "inbox"] as const;
export type DashboardAttentionKind = (typeof dashboardAttentionKinds)[number];

export const dashboardAttentionSeverities = ["critical", "warning", "info"] as const;
export type DashboardAttentionSeverity = (typeof dashboardAttentionSeverities)[number];

/** Number of days ahead in which an open bill, invoice or task is considered due soon. */
export const dashboardAttentionDueSoonDays = 7;

/** Last due date, inclusive, that still counts as due soon on `today`. */
export function getDashboardAttentionDueThroughDate(today: string) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dashboardAttentionDueSoonDays);
  return date.toISOString().slice(0, 10);
}

export type DashboardAttentionInvoiceCandidate = {
  cardId: string;
  cardName: string;
  logo?: string | null;
  period: string;
  dueDate: string;
  remainingAmount: number;
  status: "open" | "closed" | "overdue" | "paid";
};

export type DashboardAttentionBillCandidate = {
  id: string;
  name: string;
  categoryIcon?: string | null;
  dueDate: string;
  amount: number;
  isSettled: boolean;
  status: "paid" | "due" | "overdue";
};

/** A pending task note with a due date; completed tasks never reach the dashboard. */
export type DashboardAttentionTaskCandidate = {
  id: string;
  title: string;
  dueDate: string;
};

export type DashboardAttentionBudgetCandidate = {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIcon?: string | null;
  usagePercentage: number;
  exceededAmount: number;
  status: "onTrack" | "warning" | "reached" | "exceeded";
};

export type DashboardAttentionBudgetStatus = Exclude<
  DashboardAttentionBudgetCandidate["status"],
  "onTrack"
>;

export type DashboardAttentionItem = {
  id: string;
  kind: DashboardAttentionKind;
  severity: DashboardAttentionSeverity;
  title: string | null;
  /** Card logo for invoices. */
  logo: string | null;
  /** Category icon for bills and budgets. */
  categoryIcon: string | null;
  amount: number | null;
  dueDate: string | null;
  daysUntilDue: number | null;
  count: number | null;
  usagePercentage: number | null;
  budgetStatus: DashboardAttentionBudgetStatus | null;
  referenceId: string | null;
  period: string | null;
};

const severityRank: Record<DashboardAttentionSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

function daysBetween(from: string, to: string) {
  const millisecondsPerDay = 86_400_000;
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / millisecondsPerDay,
  );
}

function resolveDueSeverity(
  daysUntilDue: number,
  overdue: boolean,
): DashboardAttentionSeverity | null {
  if (overdue || daysUntilDue < 0) return "critical";
  if (daysUntilDue <= dashboardAttentionDueSoonDays) return "warning";
  return null;
}

/**
 * Collects what needs the user's action on the dashboard: overdue or soon-due invoices, bills and
 * tasks, budgets near, at or over their limit and pending inbox captures, ordered from the most to
 * the least urgent.
 */
export function buildDashboardAttentionItems(input: {
  today: string;
  invoices: readonly DashboardAttentionInvoiceCandidate[];
  bills: readonly DashboardAttentionBillCandidate[];
  tasks: readonly DashboardAttentionTaskCandidate[];
  budgets: readonly DashboardAttentionBudgetCandidate[];
  pendingInboxCount: number;
}): DashboardAttentionItem[] {
  const items: DashboardAttentionItem[] = [];

  for (const invoice of input.invoices) {
    if (invoice.status === "paid" || toCents(invoice.remainingAmount) <= 0) continue;
    const daysUntilDue = daysBetween(input.today, invoice.dueDate);
    const severity = resolveDueSeverity(daysUntilDue, invoice.status === "overdue");
    if (!severity) continue;
    items.push({
      id: `invoice:${invoice.cardId}:${invoice.period}`,
      kind: "invoice",
      severity,
      title: invoice.cardName,
      logo: invoice.logo ?? null,
      categoryIcon: null,
      amount: invoice.remainingAmount,
      dueDate: invoice.dueDate,
      daysUntilDue,
      count: null,
      usagePercentage: null,
      budgetStatus: null,
      referenceId: invoice.cardId,
      period: invoice.period,
    });
  }

  for (const bill of input.bills) {
    if (bill.isSettled || bill.status === "paid") continue;
    const daysUntilDue = daysBetween(input.today, bill.dueDate);
    const severity = resolveDueSeverity(daysUntilDue, bill.status === "overdue");
    if (!severity) continue;
    items.push({
      id: `bill:${bill.id}`,
      kind: "bill",
      severity,
      title: bill.name,
      logo: null,
      categoryIcon: bill.categoryIcon ?? null,
      amount: bill.amount,
      dueDate: bill.dueDate,
      daysUntilDue,
      count: null,
      usagePercentage: null,
      budgetStatus: null,
      referenceId: bill.id,
      period: null,
    });
  }

  for (const task of input.tasks) {
    const daysUntilDue = daysBetween(input.today, task.dueDate);
    const severity = resolveDueSeverity(daysUntilDue, false);
    if (!severity) continue;
    items.push({
      id: `task:${task.id}`,
      kind: "task",
      severity,
      title: task.title,
      logo: null,
      categoryIcon: null,
      amount: null,
      dueDate: task.dueDate,
      daysUntilDue,
      count: null,
      usagePercentage: null,
      budgetStatus: null,
      referenceId: task.id,
      period: null,
    });
  }

  for (const budget of input.budgets) {
    if (budget.status === "onTrack") continue;
    items.push({
      id: `budget:${budget.id}`,
      kind: "budget",
      severity: budget.status === "exceeded" ? "warning" : "info",
      title: budget.categoryName,
      logo: null,
      categoryIcon: budget.categoryIcon ?? null,
      amount: budget.status === "exceeded" ? budget.exceededAmount : null,
      dueDate: null,
      daysUntilDue: null,
      count: null,
      usagePercentage: budget.usagePercentage,
      budgetStatus: budget.status,
      referenceId: budget.categoryId,
      period: null,
    });
  }

  if (input.pendingInboxCount > 0) {
    items.push({
      id: "inbox:pending",
      kind: "inbox",
      severity: "info",
      title: null,
      logo: null,
      categoryIcon: null,
      amount: null,
      dueDate: null,
      daysUntilDue: null,
      count: input.pendingInboxCount,
      usagePercentage: null,
      budgetStatus: null,
      referenceId: null,
      period: null,
    });
  }

  return items.sort(
    (left, right) =>
      severityRank[left.severity] - severityRank[right.severity] ||
      (left.daysUntilDue ?? Number.POSITIVE_INFINITY) -
        (right.daysUntilDue ?? Number.POSITIVE_INFINITY) ||
      (right.amount ?? 0) - (left.amount ?? 0),
  );
}
