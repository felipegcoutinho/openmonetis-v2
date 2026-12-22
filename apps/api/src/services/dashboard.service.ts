import { getAttentionDueThroughDate } from "@openmonetis/domain/attention";
import type { CardClosingRule } from "@openmonetis/domain/cards";
import {
  applyInvoicePaymentsToDashboardForecast,
  buildDashboardAttentionItems,
  calculateDashboardCategoryBreakdown,
  calculateDashboardExpenseDistribution,
  calculateDashboardHistory,
  calculateDashboardMetrics,
  calculateDashboardPaymentStatus,
  calculateDashboardPeopleExpenses,
  createDefaultDashboardWidgetPreferences,
  type DashboardAttentionBillCandidate,
  type DashboardAttentionBudgetCandidate,
  type DashboardAttentionInvoiceCandidate,
  type DashboardAttentionTaskCandidate,
  type DashboardCategoryBreakdownEntry,
  type DashboardExpenseDistributionEntry,
  type DashboardMetricEntry,
  type DashboardPaymentStatusEntry,
  type DashboardPersonExpenseEntry,
  type DashboardTransactionOrigin,
  dashboardAttentionKinds,
  normalizeDashboardWidgetPreferences,
} from "@openmonetis/domain/dashboard";
import { getDebtPaymentOrigin } from "@openmonetis/domain/debts";
import { createDefaultUserPreferences } from "@openmonetis/domain/preferences";
import { getRecurringDueDate } from "@openmonetis/domain/recurring-expenses";
import { getOccurrenceAmount, type SettlementAwareRule } from "@openmonetis/domain/settlements";
import {
  addMonthsToPeriod,
  buildTransferPostings,
  deriveTransactionCompetencePeriod,
  deriveTransactionForecastPeriod,
  deriveTransactionPeriod,
  getPeriodEndDate,
  getPeriodFromDate,
  listInvoicePurchasePeriods,
  listRecurrenceDatesInPeriod,
  normalizeTransactionAmount,
  type PaymentMethod,
  type RecurrenceFrequency,
  type TransactionType,
} from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import type {
  DashboardAccountsOutput,
  DashboardAttentionOutput,
  DashboardCategoryBreakdownOutput,
  DashboardExpenseDistributionOutput,
  DashboardMetricsOutput,
  DashboardPaymentStatusOutput,
  DashboardPeopleExpensesOutput,
  DashboardSnapshotOutput,
  DashboardWidgetPreferencesInput,
  DashboardWidgetPreferencesOutput,
} from "@openmonetis/validators/dashboard";
import { type CoveredInvoicesReader, emptyCoveredInvoicesReader } from "./cards.service";

export type DashboardTransactionRecord = SettlementAwareRule & {
  id: string;
  accountId: string | null;
  adminAmount: string | null;
  amount: string;
  cardId: string | null;
  categoryId: string | null;
  categoryIcon: string | null;
  categoryName: string | null;
  categoryParentId?: string | null;
  categoryParentName?: string | null;
  categoryParentIcon?: string | null;
  condition: "single" | "installment" | "recurring";
  excludeFromBalance: boolean;
  isSettled: boolean;
  origin: DashboardTransactionOrigin;
  paymentMethod: PaymentMethod | null;
  purchaseDate: string;
  dueDate: string | null;
  boletoPaymentDate: string | null;
  settledDate?: string | null;
  personAvatarUrl: string | null;
  personId: string;
  personName: string;
  period: string;
  personRole: "admin" | "external";
  personStatus: "active" | "inactive";
  type: TransactionType;
};

export type DashboardRecurringRuleRecord = SettlementAwareRule & {
  seriesId: string;
  accountId: string | null;
  adminAmount: string | null;
  amount: string;
  categoryId: string | null;
  categoryIcon: string | null;
  categoryName: string | null;
  categoryParentId?: string | null;
  categoryParentName?: string | null;
  categoryParentIcon?: string | null;
  cardId: string | null;
  card: { closingDay: number | null; closingRule: CardClosingRule; dueDay: number } | null;
  dueDate: string | null;
  excludeFromBalance: boolean;
  frequency: RecurrenceFrequency;
  id: string;
  isSettled: boolean | null;
  origin: DashboardTransactionOrigin;
  paymentMethod: PaymentMethod;
  personAvatarUrl: string | null;
  personId: string;
  personName: string;
  personRole: "admin" | "external";
  personStatus: "active" | "inactive";
  sourceAccountId: string | null;
  sourceExcludeFromBalance: boolean;
  anchorDate: string;
  startDate: string;
  endDate?: string | null;
  destinationAccountId: string | null;
  destinationExcludeFromBalance: boolean;
  type: TransactionType;
};

export type DashboardPendingDebtInstallmentRecord = {
  amount: string;
  dueDate: string;
  recordedAsExpense: boolean;
  paymentCategoryId: string | null;
  paymentCategoryName: string | null;
  paymentCategoryIcon: string | null;
  paymentCategoryParentId: string | null;
  paymentCategoryParentName: string | null;
  paymentCategoryParentIcon: string | null;
};

export type DashboardRepository = {
  deleteWidgetPreferences(userId: string): Promise<void>;
  findWidgetPreferences(userId: string): Promise<{ hidden: string[]; order: string[] } | null>;
  listPendingDebtAgreementInstallments?(
    userId: string,
    throughPeriod: string,
  ): Promise<DashboardPendingDebtInstallmentRecord[]>;
  listInvoiceStatuses(
    userId: string,
    period: string,
  ): Promise<Array<{ cardId: string; isPaid: boolean; period: string }>>;
  listAdminInvoicePaymentAllocations(
    userId: string,
    period: string,
  ): Promise<Array<{ amount: string; cardId: string; period: string }>>;
  listRecurringOccurrenceStates(
    userId: string,
    periodEnd: Date,
  ): Promise<
    Array<{
      boletoPaymentDate: string | null;
      settledDate?: string | null;
      isSettled: boolean;
      purchaseDate: string;
      recurringSeriesId: string;
    }>
  >;
  listRecurringRules(userId: string, periodEnd: Date): Promise<DashboardRecurringRuleRecord[]>;
  listRecurringPersonSplits(
    userId: string,
    periodEnd: Date,
  ): Promise<DashboardRecurringPersonSplitRecord[]>;
  listTransactionPersonSplits(
    userId: string,
    period: string,
  ): Promise<DashboardTransactionPersonSplitRecord[]>;
  listTransactionsThroughPeriod(
    userId: string,
    period: string,
    startPeriod?: string,
  ): Promise<DashboardTransactionRecord[]>;
  saveWidgetPreferences(
    userId: string,
    preferences: DashboardWidgetPreferencesOutput,
  ): Promise<void>;
};

type DashboardPersonSplitRecord = {
  amount: string;
  personAvatarUrl: string | null;
  personId: string;
  personName: string;
  personRole: "admin" | "external";
  personStatus: "active" | "inactive";
};

type DashboardTransactionPersonSplitRecord = DashboardPersonSplitRecord & {
  transactionId: string;
};

type DashboardRecurringPersonSplitRecord = DashboardPersonSplitRecord & {
  recurringRuleId: string;
};

type DashboardAccountsReader = {
  list(userId: string, period: string): Promise<AccountOutput[]>;
};

export type DashboardAttentionSources = {
  invoices: {
    get(
      period: string,
      userId: string,
    ): Promise<{ items: readonly DashboardAttentionInvoiceCandidate[] }>;
  };
  bills: {
    get(
      period: string,
      userId: string,
    ): Promise<{ items: readonly DashboardAttentionBillCandidate[] }>;
  };
  budgets: {
    list(
      userId: string,
      query: { period: string },
    ): Promise<{ items: readonly DashboardAttentionBudgetCandidate[] }>;
  };
  inbox: {
    snapshot(userId: string, limit: number): Promise<{ pendingCount: number }>;
  };
  notes: {
    /** Pending tasks due on or before `dueBy`, overdue ones included. */
    listTaskReminders(
      userId: string,
      dueBy: string,
    ): Promise<readonly DashboardAttentionTaskCandidate[]>;
  };
  /** The user's due-soon window, the same one the notification center uses. */
  preferences: {
    get(userId: string): Promise<{ notificationDueSoonDays: number }>;
  };
};

function expandRecurringRules(
  rules: DashboardRecurringRuleRecord[],
  throughPeriod: string,
  fromPurchasePeriod?: string,
  occurrenceStates: Array<{
    boletoPaymentDate: string | null;
    settledDate?: string | null;
    isSettled: boolean;
    purchaseDate: string;
    recurringSeriesId: string;
  }> = [],
  invoiceStatuses: Array<{ cardId: string; isPaid: boolean; period: string }> = [],
) {
  const occurrenceByRuleAndDate = new Map(
    occurrenceStates.map((occurrence) => [
      `${occurrence.recurringSeriesId}:${occurrence.purchaseDate}`,
      occurrence,
    ]),
  );
  const invoiceStatusByCardAndPeriod = new Map(
    invoiceStatuses.map((invoice) => [`${invoice.cardId}:${invoice.period}`, invoice.isPaid]),
  );

  return rules.flatMap((rule) => {
    const ruleStartPeriod = getPeriodFromDate(rule.startDate);
    const startPeriod =
      fromPurchasePeriod && fromPurchasePeriod > ruleStartPeriod
        ? fromPurchasePeriod
        : ruleStartPeriod;
    const entries: DashboardTransactionRecord[] = [];

    for (
      let purchasePeriod = startPeriod;
      purchasePeriod <= addMonthsToPeriod(throughPeriod, 1);
      purchasePeriod = addMonthsToPeriod(purchasePeriod, 1)
    ) {
      for (const purchaseDate of listRecurrenceDatesInPeriod({
        dueDate: rule.dueDate,

        recurrenceEndDate: rule.configuredEndDate,

        anchorDate: rule.anchorDate,
        startDate: rule.startDate,
        endDate: rule.endDate,
        frequency: rule.frequency,
        period: purchasePeriod,
      })) {
        const dueDate = getRecurringDueDate(rule.dueDate, purchaseDate);
        const period = deriveTransactionPeriod({
          paymentMethod: rule.paymentMethod,
          purchaseDate,
          dueDate,
          card: rule.card,
        });
        const occurrence = occurrenceByRuleAndDate.get(`${rule.seriesId}:${purchaseDate}`);
        const isSettled =
          rule.paymentMethod === "credit_card"
            ? Boolean(rule.cardId && invoiceStatusByCardAndPeriod.get(`${rule.cardId}:${period}`))
            : (occurrence?.isSettled ?? rule.isSettled ?? false);
        const boletoPaymentDate = occurrence?.boletoPaymentDate ?? null;

        if (period <= throughPeriod) {
          if (rule.type === "transfer") {
            if (!rule.sourceAccountId || !rule.destinationAccountId) continue;
            entries.push(
              ...buildTransferPostings({
                sourceAccountId: rule.sourceAccountId,
                destinationAccountId: rule.destinationAccountId,
                amount: Number(rule.amount),
              }).map((posting) => ({
                id: rule.id,
                accountId: posting.accountId,
                adminAmount: rule.adminAmount,
                amount: posting.amount.toFixed(2),
                cardId: null,
                categoryId: rule.categoryId,
                categoryIcon: rule.categoryIcon,
                categoryName: rule.categoryName,
                categoryParentId: rule.categoryParentId,
                categoryParentName: rule.categoryParentName,
                categoryParentIcon: rule.categoryParentIcon,
                condition: "recurring" as const,
                excludeFromBalance:
                  posting.direction === "outgoing"
                    ? rule.sourceExcludeFromBalance
                    : rule.destinationExcludeFromBalance,
                origin: rule.origin,
                paymentMethod: rule.paymentMethod,
                purchaseDate,
                dueDate,
                boletoPaymentDate,
                personAvatarUrl: rule.personAvatarUrl,
                personId: rule.personId,
                personName: rule.personName,
                isSettled,
                period,
                personRole: rule.personRole,
                personStatus: rule.personStatus,
                type: rule.type,
              })),
            );
            continue;
          }

          entries.push({
            id: rule.id,
            occurrenceOverrides: rule.occurrenceOverrides,
            accountId: rule.accountId,
            adminAmount:
              rule.adminAmount == null
                ? null
                : getOccurrenceAmount(rule, purchaseDate, rule.adminAmount, "admin").toFixed(2),
            amount: getOccurrenceAmount(rule, purchaseDate, rule.amount).toFixed(2),
            cardId: rule.cardId,
            categoryId: rule.categoryId,
            categoryIcon: rule.categoryIcon,
            categoryName: rule.categoryName,
            categoryParentId: rule.categoryParentId,
            categoryParentName: rule.categoryParentName,
            categoryParentIcon: rule.categoryParentIcon,
            condition: "recurring",
            excludeFromBalance: rule.excludeFromBalance,
            origin: rule.origin,
            paymentMethod: rule.paymentMethod,
            purchaseDate,
            dueDate,
            boletoPaymentDate,
            settledDate: occurrence?.settledDate,
            personAvatarUrl: rule.personAvatarUrl,
            personId: rule.personId,
            personName: rule.personName,
            isSettled,
            period,
            personRole: rule.personRole,
            personStatus: rule.personStatus,
            type: rule.type,
          });
        }
      }
    }

    return entries;
  });
}

function expandRecurringPaymentStatusEntries(input: {
  invoiceStatuses: Array<{ cardId: string; isPaid: boolean; period: string }>;
  occurrenceStates: Array<{
    boletoPaymentDate: string | null;
    settledDate?: string | null;
    isSettled: boolean;
    purchaseDate: string;
    recurringSeriesId: string;
  }>;
  period: string;
  rules: DashboardRecurringRuleRecord[];
}) {
  const invoiceStatusByCard = new Map(
    input.invoiceStatuses.map((invoice) => [`${invoice.cardId}:${invoice.period}`, invoice.isPaid]),
  );
  const occurrenceStatusByRuleAndDate = new Map(
    input.occurrenceStates.map((occurrence) => [
      `${occurrence.recurringSeriesId}:${occurrence.purchaseDate}`,
      occurrence.isSettled,
    ]),
  );

  return input.rules.flatMap((rule) => {
    if (rule.type === "transfer") return [];

    const startPeriod = getPeriodFromDate(rule.startDate);
    const entries: DashboardPaymentStatusEntry[] = [];

    for (
      let purchasePeriod = startPeriod;
      purchasePeriod <= addMonthsToPeriod(input.period, 1);
      purchasePeriod = addMonthsToPeriod(purchasePeriod, 1)
    ) {
      for (const purchaseDate of listRecurrenceDatesInPeriod({
        dueDate: rule.dueDate,

        recurrenceEndDate: rule.configuredEndDate,

        anchorDate: rule.anchorDate,
        startDate: rule.startDate,
        endDate: rule.endDate,
        frequency: rule.frequency,
        period: purchasePeriod,
      })) {
        const period = deriveTransactionPeriod({
          paymentMethod: rule.paymentMethod,
          purchaseDate,
          dueDate: getRecurringDueDate(rule.dueDate, purchaseDate),
          card: rule.card,
        });
        if (period !== input.period) continue;

        entries.push({
          adminAmount:
            rule.adminAmount === null
              ? null
              : getOccurrenceAmount(rule, purchaseDate, rule.adminAmount, "admin"),
          isSettled:
            rule.paymentMethod === "credit_card"
              ? Boolean(rule.cardId && invoiceStatusByCard.get(`${rule.cardId}:${period}`))
              : (occurrenceStatusByRuleAndDate.get(`${rule.seriesId}:${purchaseDate}`) ??
                rule.isSettled ??
                false),
          origin: rule.origin,
          period,
          type: rule.type,
        });
      }
    }

    return entries;
  });
}

function expandRecurringExpenseDistributionEntries(
  rules: DashboardRecurringRuleRecord[],
  period: string,
) {
  const purchasePeriods = [...listInvoicePurchasePeriods(period), addMonthsToPeriod(period, 1)];

  return rules.flatMap((rule) => {
    if (rule.adminAmount === null) return [];
    const entries: DashboardExpenseDistributionEntry[] = [];

    for (const purchasePeriod of purchasePeriods) {
      for (const purchaseDate of listRecurrenceDatesInPeriod({
        dueDate: rule.dueDate,

        recurrenceEndDate: rule.configuredEndDate,

        anchorDate: rule.anchorDate,
        startDate: rule.startDate,
        endDate: rule.endDate,
        frequency: rule.frequency,
        period: purchasePeriod,
      })) {
        const transactionPeriod = deriveTransactionPeriod({
          paymentMethod: rule.paymentMethod,
          purchaseDate,
          dueDate: getRecurringDueDate(rule.dueDate, purchaseDate),
          card: rule.card,
        });
        const competencePeriod = deriveTransactionCompetencePeriod({
          paymentMethod: rule.paymentMethod,
          period: transactionPeriod,
          purchaseDate,
        });
        if (competencePeriod !== period) continue;

        entries.push({
          amount: getOccurrenceAmount(rule, purchaseDate, rule.adminAmount, "admin"),
          condition: "recurring",
          origin: rule.origin,
          paymentMethod: rule.paymentMethod,
          period: competencePeriod,
          personRole: "admin",
          type: rule.type,
        });
      }
    }

    return entries;
  });
}

function buildPrimaryPersonMetricEntries(
  transactions: DashboardTransactionRecord[],
): DashboardMetricEntry[] {
  return transactions.map((transaction) => {
    const adminAmount = Number(transaction.adminAmount ?? 0);
    const amount =
      transaction.type === "transfer" || transaction.origin === "invoiceAdjustment"
        ? Math.sign(Number(transaction.amount)) * Math.abs(adminAmount)
        : normalizeTransactionAmount(transaction.type, adminAmount);
    const forecastPeriod = deriveTransactionForecastPeriod({
      dueDate: transaction.dueDate,
      isSettled: transaction.isSettled,
      paymentMethod: transaction.paymentMethod,
      period: transaction.period,
    });

    return {
      accountId: transaction.accountId,
      amount,
      cardId: transaction.cardId,
      excludeFromBalance: transaction.excludeFromBalance,
      forecastAmount: amount,
      forecastPeriod,
      origin: transaction.origin,
      period: deriveTransactionCompetencePeriod({
        paymentMethod: transaction.paymentMethod,
        period: transaction.period,
        purchaseDate: transaction.purchaseDate,
      }),
      personRole: transaction.adminAmount === null ? transaction.personRole : ("admin" as const),
      type: transaction.type,
    };
  });
}

function settlePaidInvoicePurchases(
  transactions: DashboardTransactionRecord[],
  invoiceStatuses: Array<{ cardId: string; isPaid: boolean; period: string }>,
) {
  const paidInvoices = new Set(
    invoiceStatuses
      .filter((invoice) => invoice.isPaid)
      .map((invoice) => `${invoice.cardId}:${invoice.period}`),
  );
  return transactions.map((transaction) =>
    paidInvoices.has(`${transaction.cardId}:${transaction.period}`)
      ? { ...transaction, isSettled: true }
      : transaction,
  );
}

function totalAccountBalance(accounts: AccountOutput[]) {
  return (
    accounts.reduce(
      (total, account) =>
        account.isArchived || account.excludeFromBalance
          ? total
          : total + Math.round(account.summary.balance * 100),
      0,
    ) / 100
  );
}

export function createDashboardService(
  repository: DashboardRepository,
  accountsReader: DashboardAccountsReader,
  attentionSources?: DashboardAttentionSources,
  coveredInvoices: CoveredInvoicesReader = emptyCoveredInvoicesReader,
) {
  async function listInvoiceStatuses(
    period: string,
    userId: string,
    options: { includeOpenCredits: boolean },
  ) {
    const [statuses, invoices] = await Promise.all([
      repository.listInvoiceStatuses(userId, period),
      coveredInvoices.listCoveredInvoices(userId, period),
    ]);
    // A credit invoice may have no stored state, so the covered ones are added, not only marked.
    return [
      ...statuses,
      ...invoices
        .filter(
          (invoice) =>
            invoice.period <= period && (options.includeOpenCredits || !invoice.isCreditOpen),
        )
        .map(({ cardId, period }) => ({ cardId, period, isPaid: true })),
    ];
  }

  return {
    async getAttention(period: string, userId: string): Promise<DashboardAttentionOutput> {
      if (!attentionSources) throw new Error("Dashboard attention sources are not configured");
      const today = getCurrentDateInBrazil();
      const dueSoonDays = await attentionSources.preferences
        .get(userId)
        .then((preferences) => preferences.notificationDueSoonDays)
        .catch(() => createDefaultUserPreferences().notificationDueSoonDays);
      const [invoices, bills, tasks, budgets, inbox] = await Promise.allSettled([
        attentionSources.invoices.get(period, userId),
        attentionSources.bills.get(period, userId),
        attentionSources.notes.listTaskReminders(
          userId,
          getAttentionDueThroughDate(today, dueSoonDays),
        ),
        attentionSources.budgets.list(userId, { period }),
        attentionSources.inbox.snapshot(userId, 1),
      ]);
      const results = { invoice: invoices, bill: bills, task: tasks, budget: budgets, inbox };
      const failures = Object.values(results).filter((result) => result.status === "rejected");
      if (failures.length === Object.keys(results).length) throw failures[0]?.reason;

      return {
        period,
        items: buildDashboardAttentionItems({
          today,
          dueSoonDays,
          invoices: invoices.status === "fulfilled" ? invoices.value.items : [],
          bills: bills.status === "fulfilled" ? bills.value.items : [],
          tasks: tasks.status === "fulfilled" ? tasks.value : [],
          budgets: budgets.status === "fulfilled" ? budgets.value.items : [],
          pendingInboxCount: inbox.status === "fulfilled" ? inbox.value.pendingCount : 0,
        }),
        unavailableSources: dashboardAttentionKinds.filter(
          (kind) => results[kind].status === "rejected",
        ),
      };
    },
    async getWidgetPreferences(userId: string): Promise<DashboardWidgetPreferencesOutput> {
      return normalizeDashboardWidgetPreferences(await repository.findWidgetPreferences(userId));
    },

    async updateWidgetPreferences(
      input: DashboardWidgetPreferencesInput,
      userId: string,
    ): Promise<DashboardWidgetPreferencesOutput> {
      const preferences = normalizeDashboardWidgetPreferences(input);
      await repository.saveWidgetPreferences(userId, preferences);
      return preferences;
    },

    async resetWidgetPreferences(userId: string): Promise<DashboardWidgetPreferencesOutput> {
      await repository.deleteWidgetPreferences(userId);
      return createDefaultDashboardWidgetPreferences();
    },

    async getSnapshot(period: string, userId: string): Promise<DashboardSnapshotOutput> {
      const transactionPromises = new Map<string, Promise<DashboardTransactionRecord[]>>();
      let recurringRulesPromise: Promise<DashboardRecurringRuleRecord[]> | undefined;
      let occurrenceStatesPromise:
        | Promise<
            Array<{
              boletoPaymentDate: string | null;
              settledDate?: string | null;
              isSettled: boolean;
              purchaseDate: string;
              recurringSeriesId: string;
            }>
          >
        | undefined;
      let invoiceStatusesPromise:
        | Promise<Array<{ cardId: string; isPaid: boolean; period: string }>>
        | undefined;
      let adminInvoicePaymentsPromise:
        | Promise<Array<{ amount: string; cardId: string; period: string }>>
        | undefined;
      let transactionSplitsPromise: Promise<DashboardTransactionPersonSplitRecord[]> | undefined;
      let recurringSplitsPromise: Promise<DashboardRecurringPersonSplitRecord[]> | undefined;
      let pendingDebtInstallmentsPromise:
        | Promise<DashboardPendingDebtInstallmentRecord[]>
        | undefined;
      const accountPromises = new Map<string, Promise<AccountOutput[]>>();
      const end = getPeriodEndDate(period);

      const sharedRepository: DashboardRepository = {
        ...repository,
        listPendingDebtAgreementInstallments() {
          pendingDebtInstallmentsPromise ??=
            repository.listPendingDebtAgreementInstallments?.(userId, period) ??
            Promise.resolve([]);
          return pendingDebtInstallmentsPromise;
        },
        listTransactionsThroughPeriod(_requestedUserId, requestedPeriod, startPeriod) {
          const key = `${requestedPeriod}:${startPeriod ?? ""}`;
          const cached = transactionPromises.get(key);
          if (cached) return cached;
          const request = repository.listTransactionsThroughPeriod(
            userId,
            requestedPeriod,
            startPeriod,
          );
          transactionPromises.set(key, request);
          return request;
        },
        listRecurringRules() {
          recurringRulesPromise ??= repository.listRecurringRules(userId, end);
          return recurringRulesPromise;
        },
        listRecurringOccurrenceStates() {
          occurrenceStatesPromise ??= repository.listRecurringOccurrenceStates(userId, end);
          return occurrenceStatesPromise;
        },
        listInvoiceStatuses() {
          invoiceStatusesPromise ??= repository.listInvoiceStatuses(userId, period);
          return invoiceStatusesPromise;
        },
        listAdminInvoicePaymentAllocations() {
          adminInvoicePaymentsPromise ??= repository.listAdminInvoicePaymentAllocations(
            userId,
            period,
          );
          return adminInvoicePaymentsPromise;
        },
        listTransactionPersonSplits() {
          transactionSplitsPromise ??= repository.listTransactionPersonSplits(userId, period);
          return transactionSplitsPromise;
        },
        listRecurringPersonSplits() {
          recurringSplitsPromise ??= repository.listRecurringPersonSplits(userId, end);
          return recurringSplitsPromise;
        },
      };
      const sharedAccountsReader: DashboardAccountsReader = {
        list(_requestedUserId, requestedPeriod) {
          const cached = accountPromises.get(requestedPeriod);
          if (cached) return cached;
          const request = accountsReader.list(userId, requestedPeriod);
          accountPromises.set(requestedPeriod, request);
          return request;
        },
      };
      let coveredInvoicesPromise:
        | ReturnType<CoveredInvoicesReader["listCoveredInvoices"]>
        | undefined;
      const snapshotService = createDashboardService(
        sharedRepository,
        sharedAccountsReader,
        undefined,
        {
          listCoveredInvoices() {
            coveredInvoicesPromise ??= coveredInvoices.listCoveredInvoices(userId, period);
            return coveredInvoicesPromise;
          },
        },
      );

      const [
        metrics,
        accounts,
        paymentStatus,
        expenseDistribution,
        categoryBreakdown,
        peopleExpenses,
      ] = await Promise.all([
        snapshotService.getMetrics(period, userId),
        snapshotService.getAccounts(period, userId),
        snapshotService.getPaymentStatus(period, userId),
        snapshotService.getExpenseDistribution(period, userId),
        snapshotService.getCategoryBreakdown(period, userId),
        snapshotService.getPeopleExpenses(period, userId),
      ]);

      return {
        metrics,
        accounts,
        paymentStatus,
        expenseDistribution,
        categoryBreakdown,
        peopleExpenses,
      };
    },

    async getMetrics(period: string, userId: string): Promise<DashboardMetricsOutput> {
      const previousPeriod = addMonthsToPeriod(period, -1);
      const historyPeriods = Array.from({ length: 6 }, (_, index) =>
        addMonthsToPeriod(period, index - 5),
      );
      const [
        transactions,
        recurringRules,
        occurrenceStates,
        invoiceStatuses,
        adminInvoicePayments,
        pendingDebtInstallments,
        currentAccounts,
        previousAccounts,
      ] = await Promise.all([
        repository.listTransactionsThroughPeriod(userId, period),
        repository.listRecurringRules(userId, getPeriodEndDate(period)),
        repository.listRecurringOccurrenceStates(userId, getPeriodEndDate(period)),
        // The forecast counts the refund until a payment settles it, so its purchases stay too.
        listInvoiceStatuses(period, userId, { includeOpenCredits: false }),
        repository.listAdminInvoicePaymentAllocations(userId, period),
        repository.listPendingDebtAgreementInstallments?.(userId, period) ?? Promise.resolve([]),
        accountsReader.list(userId, period),
        accountsReader.list(userId, previousPeriod),
      ]);
      const debtMetricEntries: DashboardMetricEntry[] = pendingDebtInstallments.map((item) => {
        const installmentPeriod = item.dueDate.slice(0, 7);
        const amount = -Math.abs(Number(item.amount));
        return {
          accountId: null,
          amount,
          cardId: null,
          excludeFromBalance: false,
          forecastAmount: amount,
          forecastPeriod: installmentPeriod,
          impactsProjectedCash: true,
          origin: getDebtPaymentOrigin(item.recordedAsExpense),
          period: installmentPeriod,
          personRole: "admin" as const,
          type: "expense" as const,
        };
      });
      const entries = [
        ...applyInvoicePaymentsToDashboardForecast(
          buildPrimaryPersonMetricEntries([
            ...settlePaidInvoicePurchases(transactions, invoiceStatuses),
            ...expandRecurringRules(
              recurringRules,
              period,
              undefined,
              occurrenceStates,
              invoiceStatuses,
            ),
          ]),
          adminInvoicePayments.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
        ),
        ...debtMetricEntries,
      ];

      return {
        period,
        previousPeriod,
        history: calculateDashboardHistory(entries, historyPeriods),
        ...calculateDashboardMetrics({
          currentAccountBalance: totalAccountBalance(currentAccounts),
          currentPeriod: period,
          entries,
          previousAccountBalance: totalAccountBalance(previousAccounts),
          previousPeriod,
        }),
      };
    },

    async getAccounts(period: string, userId: string): Promise<DashboardAccountsOutput> {
      const items = (await accountsReader.list(userId, period))
        .filter((account) => !account.isArchived)
        .map((account) => ({
          id: account.id,
          name: account.name,
          type: account.type,
          logo: account.logo,
          balance: account.summary.balance,
          excludeFromBalance: account.excludeFromBalance,
        }))
        .sort((left, right) => left.name.localeCompare(right.name));
      const totalBalanceCents = items.reduce(
        (total, account) =>
          account.excludeFromBalance ? total : total + Math.round(account.balance * 100),
        0,
      );

      return {
        period,
        scope: {
          accountingBasis: "cash",
          includePending: false,
          personScope: "primary",
        },
        totalBalance: totalBalanceCents / 100,
        items,
      };
    },

    async getPaymentStatus(period: string, userId: string): Promise<DashboardPaymentStatusOutput> {
      const end = getPeriodEndDate(period);
      const [
        transactions,
        recurringRules,
        occurrenceStates,
        invoiceStatuses,
        pendingDebtInstallments,
      ] = await Promise.all([
        repository.listTransactionsThroughPeriod(userId, period, period),
        repository.listRecurringRules(userId, end),
        repository.listRecurringOccurrenceStates(userId, end),
        listInvoiceStatuses(period, userId, { includeOpenCredits: true }),
        repository.listPendingDebtAgreementInstallments?.(userId, period) ?? Promise.resolve([]),
      ]);
      const entries: DashboardPaymentStatusEntry[] = [
        ...settlePaidInvoicePurchases(transactions, invoiceStatuses).map((transaction) => ({
          adminAmount: transaction.adminAmount === null ? null : Number(transaction.adminAmount),
          isSettled: transaction.isSettled,
          origin: transaction.origin,
          period: transaction.period,
          type: transaction.type,
        })),
        ...expandRecurringPaymentStatusEntries({
          invoiceStatuses,
          occurrenceStates,
          period,
          rules: recurringRules,
        }),
        ...pendingDebtInstallments
          .filter((item) => item.dueDate.slice(0, 7) === period)
          .map((item) => ({
            adminAmount: -Math.abs(Number(item.amount)),
            isSettled: false,
            origin: getDebtPaymentOrigin(item.recordedAsExpense),
            period,
            type: "expense" as const,
          })),
      ];

      return { period, ...calculateDashboardPaymentStatus(entries, period) };
    },

    async getExpenseDistribution(
      period: string,
      userId: string,
    ): Promise<DashboardExpenseDistributionOutput> {
      const [transactions, recurringRules, pendingDebtInstallments] = await Promise.all([
        repository.listTransactionsThroughPeriod(userId, period, period),
        repository.listRecurringRules(userId, getPeriodEndDate(period)),
        repository.listPendingDebtAgreementInstallments?.(userId, period) ?? Promise.resolve([]),
      ]);
      const entries: DashboardExpenseDistributionEntry[] = [
        ...transactions.flatMap((transaction) =>
          transaction.adminAmount === null || transaction.paymentMethod === null
            ? []
            : [
                {
                  amount: Number(transaction.adminAmount),
                  condition: transaction.condition,
                  origin: transaction.origin,
                  paymentMethod: transaction.paymentMethod,
                  period: deriveTransactionCompetencePeriod({
                    paymentMethod: transaction.paymentMethod,
                    period: transaction.period,
                    purchaseDate: transaction.purchaseDate,
                  }),
                  personRole: "admin" as const,
                  type: transaction.type,
                },
              ],
        ),
        ...expandRecurringExpenseDistributionEntries(recurringRules, period),
        ...pendingDebtInstallments
          .filter((item) => !item.recordedAsExpense && item.dueDate.slice(0, 7) === period)
          .map((item) => ({
            amount: -Math.abs(Number(item.amount)),
            condition: "installment" as const,
            origin: "debtPayment" as const,
            paymentMethod: "boleto" as const,
            period,
            personRole: "admin" as const,
            type: "expense" as const,
          })),
      ];

      return { period, ...calculateDashboardExpenseDistribution(entries, period) };
    },

    async getCategoryBreakdown(
      period: string,
      userId: string,
    ): Promise<DashboardCategoryBreakdownOutput> {
      const previousPeriod = addMonthsToPeriod(period, -1);
      const [transactions, recurringRules, pendingDebtInstallments] = await Promise.all([
        repository.listTransactionsThroughPeriod(userId, period, previousPeriod),
        repository.listRecurringRules(userId, getPeriodEndDate(period)),
        repository.listPendingDebtAgreementInstallments?.(userId, period) ?? Promise.resolve([]),
      ]);
      const recurringTransactions = expandRecurringRules(
        recurringRules,
        period,
        listInvoicePurchasePeriods(previousPeriod)[0],
      );
      const entries: DashboardCategoryBreakdownEntry[] = [
        ...[...transactions, ...recurringTransactions].flatMap((transaction) => {
          if (
            transaction.adminAmount === null ||
            transaction.categoryId === null ||
            transaction.categoryName === null
          ) {
            return [];
          }

          return [
            {
              amount: Number(transaction.adminAmount),
              categoryId: transaction.categoryId,
              categoryIcon: transaction.categoryIcon,
              categoryName: transaction.categoryName,
              categoryParentId: transaction.categoryParentId,
              categoryParentName: transaction.categoryParentName,
              categoryParentIcon: transaction.categoryParentIcon,
              origin: transaction.origin,
              period: deriveTransactionCompetencePeriod({
                paymentMethod: transaction.paymentMethod,
                period: transaction.period,
                purchaseDate: transaction.purchaseDate,
              }),
              personRole: "admin" as const,
              type: transaction.type,
            },
          ];
        }),
        ...pendingDebtInstallments.flatMap((item) => {
          const itemPeriod = item.dueDate.slice(0, 7);
          if (
            item.recordedAsExpense ||
            !item.paymentCategoryId ||
            !item.paymentCategoryName ||
            (itemPeriod !== period && itemPeriod !== previousPeriod)
          ) {
            return [];
          }
          return [
            {
              amount: -Math.abs(Number(item.amount)),
              categoryId: item.paymentCategoryId,
              categoryIcon: item.paymentCategoryIcon,
              categoryName: item.paymentCategoryName,
              categoryParentId: item.paymentCategoryParentId,
              categoryParentName: item.paymentCategoryParentName,
              categoryParentIcon: item.paymentCategoryParentIcon,
              origin: "debtPayment" as const,
              period: itemPeriod,
              personRole: "admin" as const,
              type: "expense" as const,
            },
          ];
        }),
      ];

      return {
        period,
        previousPeriod,
        ...calculateDashboardCategoryBreakdown(entries, period, previousPeriod),
      };
    },

    async getPeopleExpenses(
      period: string,
      userId: string,
    ): Promise<DashboardPeopleExpensesOutput> {
      const previousPeriod = addMonthsToPeriod(period, -1);
      const end = getPeriodEndDate(period);
      const [transactions, recurringRules, transactionSplits, recurringSplits] = await Promise.all([
        repository.listTransactionsThroughPeriod(userId, period, previousPeriod),
        repository.listRecurringRules(userId, end),
        repository.listTransactionPersonSplits(userId, period),
        repository.listRecurringPersonSplits(userId, end),
      ]);
      const transactionSplitsById = groupPersonSplits(transactionSplits, "transactionId");
      const recurringSplitsById = groupPersonSplits(recurringSplits, "recurringRuleId");
      const entries: DashboardPersonExpenseEntry[] = [
        ...buildPersonExpenseEntries(transactions, transactionSplitsById),
        ...buildPersonExpenseEntries(
          expandRecurringRules(
            recurringRules,
            period,
            listInvoicePurchasePeriods(previousPeriod)[0],
          ),
          recurringSplitsById,
        ),
      ];

      return {
        period,
        previousPeriod,
        ...calculateDashboardPeopleExpenses(entries, period, previousPeriod),
      };
    },
  };
}

function groupPersonSplits<
  Row extends DashboardPersonSplitRecord,
  Key extends "transactionId" | "recurringRuleId",
>(records: Array<Row & Record<Key, string>>, key: Key) {
  const groups = new Map<string, DashboardPersonSplitRecord[]>();
  for (const record of records) {
    const id = record[key];
    groups.set(id, [...(groups.get(id) ?? []), record]);
  }
  return groups;
}

function buildPersonExpenseEntries(
  transactions: DashboardTransactionRecord[],
  splitsById: Map<string, DashboardPersonSplitRecord[]>,
): DashboardPersonExpenseEntry[] {
  return transactions.flatMap((transaction) => {
    const splits = splitsById.get(transaction.id);
    const people = splits?.length
      ? splits
      : [
          {
            amount: transaction.amount,
            personAvatarUrl: transaction.personAvatarUrl,
            personId: transaction.personId,
            personName: transaction.personName,
            personRole: transaction.personRole,
            personStatus: transaction.personStatus,
          },
        ];

    return people.map((person) => ({
      amount: getOccurrenceAmount(
        transaction,
        transaction.purchaseDate,
        person.amount,
        person.personId,
      ),
      excludeFromBalance: transaction.excludeFromBalance,
      origin: transaction.origin,
      period: deriveTransactionCompetencePeriod({
        paymentMethod: transaction.paymentMethod,
        period: transaction.period,
        purchaseDate: transaction.purchaseDate,
      }),
      personAvatarUrl: person.personAvatarUrl,
      personId: person.personId,
      personName: person.personName,
      personRole: person.personRole,
      personStatus: person.personStatus,
      type: transaction.type,
    }));
  });
}

export type DashboardService = ReturnType<typeof createDashboardService>;
