import type { AccountType } from "./accounts";
import type { CardClosingRule } from "./cards";
import { fromCents, toCents } from "./money";
import { getRecurringDueDate } from "./recurring-expenses";
import { getOccurrenceAmount, type SettlementAwareRule } from "./settlements";
import {
  addMonthsToPeriod,
  calculateExpenseImpact,
  deriveTransactionPeriod,
  listRecurrenceDatesInPeriod,
  type PaymentMethod,
  type RecurrenceFrequency,
  settlesCountedSpending,
  type TransactionCondition,
  type TransactionOrigin,
  type TransactionType,
} from "./transactions";

/** Optional single-choice 50/30/20 classification assigned to a transaction or recurring rule. */
export const budgetBuckets = ["needs", "wants", "savings"] as const;
export type BudgetBucket = (typeof budgetBuckets)[number];

export const budgetRuleStatuses = [
  "onTrack",
  "nearTarget",
  "overTarget",
  "underTarget",
  "noIncome",
] as const;
export type BudgetRuleBucketStatus = (typeof budgetRuleStatuses)[number];

export const budgetRuleModes = ["actual", "forecast"] as const;
export type BudgetRuleMode = (typeof budgetRuleModes)[number];

export type BudgetRuleTargets = {
  needsPercentage: number;
  wantsPercentage: number;
  savingsPercentage: number;
};

export const defaultBudgetRuleTargets: BudgetRuleTargets = {
  needsPercentage: 50,
  wantsPercentage: 30,
  savingsPercentage: 20,
};

export const budgetRulePresets: ReadonlyArray<{
  id: string;
  label: string;
  targets: BudgetRuleTargets;
}> = [
  {
    id: "50-30-20",
    label: "50 / 30 / 20",
    targets: { needsPercentage: 50, wantsPercentage: 30, savingsPercentage: 20 },
  },
  {
    id: "60-20-20",
    label: "60 / 20 / 20",
    targets: { needsPercentage: 60, wantsPercentage: 20, savingsPercentage: 20 },
  },
  {
    id: "50-20-30",
    label: "50 / 20 / 30",
    targets: { needsPercentage: 50, wantsPercentage: 20, savingsPercentage: 30 },
  },
  {
    id: "70-20-10",
    label: "70 / 20 / 10",
    targets: { needsPercentage: 70, wantsPercentage: 20, savingsPercentage: 10 },
  },
];

export const defaultBudgetRuleHistoryMonths = 6;

export function isValidBudgetRuleTargets(targets: BudgetRuleTargets) {
  const values = [targets.needsPercentage, targets.wantsPercentage, targets.savingsPercentage];
  return (
    values.every((value) => Number.isInteger(value) && value >= 0 && value <= 100) &&
    values[0] + values[1] + values[2] === 100
  );
}

/**
 * Only outgoing expenses and regular transfers can receive a 50/30/20 classification.
 * Income forms the 100% base; system settlements and balance adjustments are excluded.
 */
export function canAssignBudgetBucket(
  type: TransactionType,
  origin: TransactionOrigin = "regular",
) {
  if (type === "income") return false;
  if (type === "transfer") return origin === "regular";
  if (
    settlesCountedSpending(origin) ||
    origin === "accountBalanceAdjustment" ||
    origin === "personSettlement"
  ) {
    return false;
  }
  return true;
}

const needsKeywords = [
  "moradia",
  "aluguel",
  "condominio",
  "alimentacao",
  "mercado",
  "supermercado",
  "transporte",
  "combustivel",
  "saude",
  "farmacia",
  "medico",
  "educacao",
  "escola",
  "faculdade",
  "energia",
  "agua",
  "luz",
  "gas",
  "internet",
  "telefone",
  "celular",
  "imposto",
  "impostos",
  "seguro",
  "pets",
  "veterinario",
  "essenciais",
];

const wantsKeywords = [
  "lazer",
  "entretenimento",
  "restaurante",
  "restaurantes",
  "delivery",
  "compras",
  "vestuario",
  "roupas",
  "assinatura",
  "assinaturas",
  "streaming",
  "viagem",
  "viagens",
  "presente",
  "presentes",
  "bar",
  "bares",
  "hobby",
  "hobbies",
  "beleza",
  "cuidados pessoais",
  "desejos",
  "estilo de vida",
];

const savingsKeywords = [
  "investimento",
  "investimentos",
  "poupanca",
  "reserva",
  "meta",
  "metas",
  "divida",
  "dividas",
  "juros e multas",
  "financiamento",
  "emprestimo",
  "previdencia",
  "aposentadoria",
  "aporte",
  "aportes",
];

function normalizeKeywordText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function matchCategoryKeywords(text: string): BudgetBucket | null {
  const normalized = normalizeKeywordText(text);
  if (!normalized) return null;
  if (savingsKeywords.some((keyword) => normalized.includes(keyword))) return "savings";
  if (needsKeywords.some((keyword) => normalized.includes(keyword))) return "needs";
  if (wantsKeywords.some((keyword) => normalized.includes(keyword))) return "wants";
  return null;
}

/**
 * Pure non-binding suggestion for the UI. Never persisted automatically without user choice.
 */
export function suggestBudgetBucket(input: {
  type: TransactionType;
  origin?: TransactionOrigin;
  categoryName?: string | null;
  parentCategoryName?: string | null;
  destinationAccountType?: AccountType | null;
}): BudgetBucket | null {
  const origin = input.origin ?? "regular";
  if (!canAssignBudgetBucket(input.type, origin)) return null;
  if (input.type === "transfer") {
    return input.destinationAccountType === "savings" ||
      input.destinationAccountType === "investment"
      ? "savings"
      : null;
  }
  if (origin === "debtPayment") return "savings";
  if (input.categoryName) {
    const direct = matchCategoryKeywords(input.categoryName);
    if (direct) return direct;
  }
  if (input.parentCategoryName) {
    const parent = matchCategoryKeywords(input.parentCategoryName);
    if (parent) return parent;
  }
  return null;
}

export type BudgetRuleActualEntry = {
  id: string;
  recordId: string;
  name: string;
  date: string;
  period: string;
  type: TransactionType;
  origin: TransactionOrigin;
  condition: TransactionCondition;
  amount: string | number;
  budgetBucket: BudgetBucket | null;
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName?: string | null;
  categoryIcon: string | null;
  destinationAccountType?: AccountType | null;
  excludeFromBalance?: boolean;
};

export type BudgetRuleRecurringEntry = SettlementAwareRule & {
  id: string;
  name: string;
  type: TransactionType;
  amount: string | number;
  budgetBucket: BudgetBucket | null;
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName?: string | null;
  categoryIcon: string | null;
  destinationAccountType?: AccountType | null;
  excludeFromBalance?: boolean;
  occurrenceAccountExclusions?: Record<string, boolean>;
  isSettled?: boolean | null;
  anchorDate: string;
  startDate: string;
  endDate?: string | null;
  frequency: RecurrenceFrequency;
  paymentMethod: PaymentMethod;
  dueDate: string | null;
  status: "active" | "paused" | "cancelled";
  card: { closingDay: number | null; closingRule?: CardClosingRule; dueDay: number } | null;
};

export type BudgetRulePendingDebtInstallment = {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  recordedAsExpense: boolean;
  amount: string | number;
  dueDate: string;
};

export type BudgetRuleBucketSummary = {
  bucket: BudgetBucket;
  targetPercentage: number;
  targetAmount: number;
  actualAmount: number;
  actualPercentage: number | null;
  /** Positive means room left for needs/wants or surplus above goal for savings. */
  differenceAmount: number;
  status: BudgetRuleBucketStatus;
  transactionCount: number;
};

export type BudgetRuleItemOutput = {
  id: string;
  targetKind: "transaction" | "recurringRule" | "pendingDebt";
  targetId: string;
  name: string;
  date: string;
  type: TransactionType;
  origin: TransactionOrigin;
  condition: TransactionCondition;
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  budgetBucket: BudgetBucket | null;
  suggestedBucket: BudgetBucket | null;
  editable: boolean;
};

export type BudgetRuleHistoryPoint = {
  period: string;
  incomeAmount: number;
  needsAmount: number;
  wantsAmount: number;
  savingsAmount: number;
  unclassifiedAmount: number;
  needsPercentage: number | null;
  wantsPercentage: number | null;
  savingsPercentage: number | null;
  unclassifiedPercentage: number | null;
};

export type BudgetRuleReport = {
  period: string;
  mode: BudgetRuleMode;
  targets: BudgetRuleTargets;
  incomeAmount: number;
  classifiedAmount: number;
  unclassifiedAmount: number;
  unclassifiedPercentage: number | null;
  unclassifiedCount: number;
  /** Income minus classified (needs + wants + savings) minus unclassified expenses. */
  unallocatedBalanceAmount: number;
  unallocatedBalancePercentage: number | null;
  buckets: BudgetRuleBucketSummary[];
  items: BudgetRuleItemOutput[];
  history: BudgetRuleHistoryPoint[];
};

type PeriodAccumulator = {
  incomeCents: number;
  bucketCents: Record<BudgetBucket, number>;
  bucketCounts: Record<BudgetBucket, number>;
  unclassifiedCents: number;
  unclassifiedCount: number;
};

function createPeriodAccumulator(): PeriodAccumulator {
  return {
    incomeCents: 0,
    bucketCents: { needs: 0, wants: 0, savings: 0 },
    bucketCounts: { needs: 0, wants: 0, savings: 0 },
    unclassifiedCents: 0,
    unclassifiedCount: 0,
  };
}

function listPeriods(startPeriod: string, endPeriod: string) {
  const periods: string[] = [];
  for (let current = startPeriod; current <= endPeriod; current = addMonthsToPeriod(current, 1)) {
    periods.push(current);
  }
  return periods;
}

function roundPercentage(valueCents: number, baseCents: number): number | null {
  if (baseCents <= 0) return null;
  const rounded = Math.round((valueCents / baseCents) * 1000) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function resolveBucketStatus(
  bucket: BudgetBucket,
  actualCents: number,
  targetCents: number,
  incomeCents: number,
): BudgetRuleBucketStatus {
  if (incomeCents <= 0) return "noIncome";
  if (bucket === "savings") {
    if (actualCents >= targetCents) return "onTrack";
    if (targetCents > 0 && actualCents >= Math.round(targetCents * 0.75)) return "nearTarget";
    return "underTarget";
  }
  if (actualCents > targetCents) return "overTarget";
  if (targetCents > 0 && actualCents >= Math.round(targetCents * 0.9)) return "nearTarget";
  return "onTrack";
}

function addClassifiedOrUnclassified(
  acc: PeriodAccumulator,
  type: TransactionType,
  amountCents: number,
  bucket: BudgetBucket | null,
  countItem: boolean,
) {
  if (type === "transfer") {
    if (!bucket) return;
    acc.bucketCents[bucket] += amountCents;
    if (countItem) acc.bucketCounts[bucket] += 1;
    return;
  }
  if (bucket) {
    acc.bucketCents[bucket] += amountCents;
    if (countItem) acc.bucketCounts[bucket] += 1;
    return;
  }
  acc.unclassifiedCents += amountCents;
  if (countItem) acc.unclassifiedCount += 1;
}

export function calculateBudgetRuleReport(input: {
  period: string;
  mode: BudgetRuleMode;
  targets: BudgetRuleTargets;
  historyMonths?: number;
  actualEntries: readonly BudgetRuleActualEntry[];
  recurringRules: readonly BudgetRuleRecurringEntry[];
  pendingDebtInstallments?: readonly BudgetRulePendingDebtInstallment[];
}): BudgetRuleReport {
  const rawHistoryMonths = input.historyMonths ?? defaultBudgetRuleHistoryMonths;
  const historyMonths = Number.isFinite(rawHistoryMonths)
    ? Math.max(1, Math.trunc(rawHistoryMonths))
    : defaultBudgetRuleHistoryMonths;
  const startPeriod = addMonthsToPeriod(input.period, -(historyMonths - 1));
  const periods = listPeriods(startPeriod, input.period);
  const byPeriod = new Map<string, PeriodAccumulator>(
    periods.map((period) => [period, createPeriodAccumulator()]),
  );
  const currentPeriodItems: BudgetRuleItemOutput[] = [];

  for (const entry of input.actualEntries) {
    if (entry.excludeFromBalance) continue;
    const acc = byPeriod.get(entry.period);
    if (!acc) continue;
    if (
      settlesCountedSpending(entry.origin) ||
      entry.origin === "accountBalanceAdjustment" ||
      entry.origin === "personSettlement"
    ) {
      continue;
    }

    const numericAmount = Number(entry.amount);
    if (!Number.isFinite(numericAmount) || numericAmount === 0) continue;

    if (entry.type === "transfer") {
      // Only the outgoing leg (negative amount) counts so a transfer is never counted twice.
      if (numericAmount >= 0) continue;
      const transferCents = Math.abs(toCents(numericAmount));
      addClassifiedOrUnclassified(acc, "transfer", transferCents, entry.budgetBucket, true);

      if (entry.period === input.period) {
        const suggestedBucket = suggestBudgetBucket({
          type: "transfer",
          origin: entry.origin,
          destinationAccountType: entry.destinationAccountType,
        });
        currentPeriodItems.push({
          id: entry.id,
          targetKind: "transaction",
          targetId: entry.recordId,
          name: entry.name,
          date: entry.date,
          type: "transfer",
          origin: entry.origin,
          condition: entry.condition,
          amount: fromCents(transferCents),
          categoryId: entry.categoryId,
          categoryName: entry.categoryName,
          categoryIcon: entry.categoryIcon,
          budgetBucket: entry.budgetBucket,
          suggestedBucket,
          editable: canAssignBudgetBucket(entry.type, entry.origin),
        });
      }
      continue;
    }

    if (entry.type === "income" && entry.origin === "regular") {
      const incomeCents = Math.abs(toCents(numericAmount));
      acc.incomeCents += incomeCents;
      if (entry.period === input.period) {
        currentPeriodItems.push({
          id: entry.id,
          targetKind: "transaction",
          targetId: entry.recordId,
          name: entry.name,
          date: entry.date,
          type: "income",
          origin: entry.origin,
          condition: entry.condition,
          amount: fromCents(incomeCents),
          categoryId: entry.categoryId,
          categoryName: entry.categoryName,
          categoryIcon: entry.categoryIcon,
          budgetBucket: null,
          suggestedBucket: null,
          editable: false,
        });
      }
      continue;
    }

    // Expenses and expense reductions (refunds, invoice adjustments)
    const impactCents = toCents(
      calculateExpenseImpact({
        amount: numericAmount,
        origin: entry.origin,
        type: entry.type,
      }),
    );
    if (impactCents === 0) continue;
    const isReduction = entry.type === "income";
    addClassifiedOrUnclassified(acc, "expense", impactCents, entry.budgetBucket, !isReduction);

    if (entry.period === input.period && !isReduction) {
      currentPeriodItems.push({
        id: entry.id,
        targetKind: "transaction",
        targetId: entry.recordId,
        name: entry.name,
        date: entry.date,
        type: entry.type,
        origin: entry.origin,
        condition: entry.condition,
        amount: fromCents(impactCents),
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        categoryIcon: entry.categoryIcon,
        budgetBucket: entry.budgetBucket,
        suggestedBucket: suggestBudgetBucket({
          type: entry.type,
          origin: entry.origin,
          categoryName: entry.categoryName,
          parentCategoryName: entry.parentCategoryName,
        }),
        editable: canAssignBudgetBucket(entry.type, entry.origin),
      });
    }
  }

  for (const rule of input.recurringRules) {
    if (rule.status !== "active") continue;
    for (const purchasePeriod of listPeriods(
      addMonthsToPeriod(startPeriod, -3),
      addMonthsToPeriod(input.period, 1),
    )) {
      for (const purchaseDate of listRecurrenceDatesInPeriod({
        dueDate: rule.dueDate,
        recurrenceEndDate: rule.configuredEndDate,
        anchorDate: rule.anchorDate,
        startDate: rule.startDate,
        endDate: rule.endDate,
        frequency: rule.frequency,
        period: purchasePeriod,
      })) {
        if (rule.occurrenceAccountExclusions?.[purchaseDate] ?? rule.excludeFromBalance) continue;
        if (
          input.mode === "actual" &&
          (rule.occurrenceOverrides?.[purchaseDate]?.isSettled ?? rule.isSettled) !== true
        ) {
          continue;
        }
        const transactionPeriod = deriveTransactionPeriod({
          paymentMethod: rule.paymentMethod,
          purchaseDate,
          dueDate: getRecurringDueDate(rule.dueDate, purchaseDate),
          card: rule.card,
        });
        const acc = byPeriod.get(transactionPeriod);
        if (!acc) continue;
        const amountCents = Math.abs(toCents(getOccurrenceAmount(rule, purchaseDate, rule.amount)));
        if (amountCents === 0) continue;

        if (rule.type === "income") {
          acc.incomeCents += amountCents;
          if (transactionPeriod === input.period) {
            currentPeriodItems.push({
              id: `${rule.id}:${purchaseDate}`,
              targetKind: "recurringRule",
              targetId: rule.id,
              name: rule.name,
              date: purchaseDate,
              type: "income",
              origin: "regular",
              condition: "recurring",
              amount: fromCents(amountCents),
              categoryId: rule.categoryId,
              categoryName: rule.categoryName,
              categoryIcon: rule.categoryIcon,
              budgetBucket: null,
              suggestedBucket: null,
              editable: false,
            });
          }
          continue;
        }

        if (rule.type === "transfer") {
          addClassifiedOrUnclassified(acc, "transfer", amountCents, rule.budgetBucket, true);
          if (transactionPeriod === input.period) {
            const suggestedBucket = suggestBudgetBucket({
              type: "transfer",
              origin: "regular",
              destinationAccountType: rule.destinationAccountType,
            });
            currentPeriodItems.push({
              id: `${rule.id}:${purchaseDate}`,
              targetKind: "recurringRule",
              targetId: rule.id,
              name: rule.name,
              date: purchaseDate,
              type: "transfer",
              origin: "regular",
              condition: "recurring",
              amount: fromCents(amountCents),
              categoryId: rule.categoryId,
              categoryName: rule.categoryName,
              categoryIcon: rule.categoryIcon,
              budgetBucket: rule.budgetBucket,
              suggestedBucket,
              editable: true,
            });
          }
          continue;
        }

        addClassifiedOrUnclassified(acc, "expense", amountCents, rule.budgetBucket, true);
        if (transactionPeriod === input.period) {
          currentPeriodItems.push({
            id: `${rule.id}:${purchaseDate}`,
            targetKind: "recurringRule",
            targetId: rule.id,
            name: rule.name,
            date: purchaseDate,
            type: "expense",
            origin: "regular",
            condition: "recurring",
            amount: fromCents(amountCents),
            categoryId: rule.categoryId,
            categoryName: rule.categoryName,
            categoryIcon: rule.categoryIcon,
            budgetBucket: rule.budgetBucket,
            suggestedBucket: suggestBudgetBucket({
              type: "expense",
              origin: "regular",
              categoryName: rule.categoryName,
              parentCategoryName: rule.parentCategoryName,
            }),
            editable: true,
          });
        }
      }
    }
  }

  if (input.mode === "forecast") {
    for (const installment of input.pendingDebtInstallments ?? []) {
      if (installment.recordedAsExpense) continue;
      const installmentPeriod = installment.dueDate.slice(0, 7);
      const acc = byPeriod.get(installmentPeriod);
      if (!acc) continue;
      const numericAmount = Number(installment.amount);
      if (!Number.isFinite(numericAmount) || numericAmount === 0) continue;
      const amountCents = Math.abs(toCents(numericAmount));
      if (amountCents === 0) continue;
      addClassifiedOrUnclassified(acc, "expense", amountCents, null, true);
      if (installmentPeriod === input.period) {
        currentPeriodItems.push({
          id: `debt:${installment.id}:${installment.dueDate}`,
          targetKind: "pendingDebt",
          targetId: installment.id,
          name: installment.name,
          date: installment.dueDate,
          type: "expense",
          origin: "debtPayment",
          condition: "single",
          amount: fromCents(amountCents),
          categoryId: installment.categoryId,
          categoryName: installment.categoryName,
          categoryIcon: installment.categoryIcon,
          budgetBucket: null,
          suggestedBucket: "savings",
          editable: false,
        });
      }
    }
  }

  const current = byPeriod.get(input.period) ?? createPeriodAccumulator();
  const targetPercentageByBucket: Record<BudgetBucket, number> = {
    needs: input.targets.needsPercentage,
    wants: input.targets.wantsPercentage,
    savings: input.targets.savingsPercentage,
  };

  const buckets: BudgetRuleBucketSummary[] = budgetBuckets.map((bucket) => {
    const targetPercentage = targetPercentageByBucket[bucket];
    const targetCents =
      current.incomeCents > 0 ? Math.round((current.incomeCents * targetPercentage) / 100) : 0;
    const actualCents = current.bucketCents[bucket];
    const differenceCents =
      bucket === "savings" ? actualCents - targetCents : targetCents - actualCents;
    return {
      bucket,
      targetPercentage,
      targetAmount: fromCents(targetCents),
      actualAmount: fromCents(actualCents),
      actualPercentage: roundPercentage(actualCents, current.incomeCents),
      differenceAmount: fromCents(differenceCents),
      status: resolveBucketStatus(bucket, actualCents, targetCents, current.incomeCents),
      transactionCount: current.bucketCounts[bucket],
    };
  });

  const classifiedCents =
    current.bucketCents.needs + current.bucketCents.wants + current.bucketCents.savings;
  const unallocatedBalanceCents = current.incomeCents - classifiedCents - current.unclassifiedCents;

  currentPeriodItems.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.amount - a.amount;
  });

  const history: BudgetRuleHistoryPoint[] = periods.map((period) => {
    const acc = byPeriod.get(period) ?? createPeriodAccumulator();
    return {
      period,
      incomeAmount: fromCents(acc.incomeCents),
      needsAmount: fromCents(acc.bucketCents.needs),
      wantsAmount: fromCents(acc.bucketCents.wants),
      savingsAmount: fromCents(acc.bucketCents.savings),
      unclassifiedAmount: fromCents(acc.unclassifiedCents),
      needsPercentage: roundPercentage(acc.bucketCents.needs, acc.incomeCents),
      wantsPercentage: roundPercentage(acc.bucketCents.wants, acc.incomeCents),
      savingsPercentage: roundPercentage(acc.bucketCents.savings, acc.incomeCents),
      unclassifiedPercentage: roundPercentage(acc.unclassifiedCents, acc.incomeCents),
    };
  });

  return {
    period: input.period,
    mode: input.mode,
    targets: input.targets,
    incomeAmount: fromCents(current.incomeCents),
    classifiedAmount: fromCents(classifiedCents),
    unclassifiedAmount: fromCents(current.unclassifiedCents),
    unclassifiedPercentage: roundPercentage(current.unclassifiedCents, current.incomeCents),
    unclassifiedCount: current.unclassifiedCount,
    unallocatedBalanceAmount: fromCents(unallocatedBalanceCents),
    unallocatedBalancePercentage: roundPercentage(unallocatedBalanceCents, current.incomeCents),
    buckets,
    items: currentPeriodItems,
    history,
  };
}
