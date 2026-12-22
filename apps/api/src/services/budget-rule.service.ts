import {
  type BudgetBucket,
  type BudgetRuleActualEntry,
  type BudgetRulePendingDebtInstallment,
  type BudgetRuleRecurringEntry,
  type BudgetRuleTargets,
  calculateBudgetRuleReport,
  canAssignBudgetBucket,
  defaultBudgetRuleTargets,
  isValidBudgetRuleTargets,
} from "@openmonetis/domain/budget-rule";
import {
  addMonthsToPeriod,
  getPeriodEndDate,
  type TransactionOrigin,
  type TransactionType,
} from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil, getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import type {
  ClassifyBudgetRuleItemInput,
  GetBudgetRuleReportQuery,
  UpdateBudgetRuleSettingsInput,
} from "@openmonetis/validators/budget-rule";
import { badRequest, notFound } from "../utils/errors";

export type BudgetRuleRepository = {
  getSettingsForUser(userId: string): Promise<BudgetRuleTargets | null>;
  upsertSettingsForUser(userId: string, targets: BudgetRuleTargets): Promise<BudgetRuleTargets>;
  listActualEntriesForUser(
    userId: string,
    startPeriod: string,
    endPeriod: string,
  ): Promise<BudgetRuleActualEntry[]>;
  listRecurringRulesForUser(userId: string, periodEnd: Date): Promise<BudgetRuleRecurringEntry[]>;
  listPendingDebtAgreementInstallmentsForUser?(
    userId: string,
    startPeriod: string,
    endPeriod: string,
  ): Promise<BudgetRulePendingDebtInstallment[]>;
  findTransactionClassificationTargetForUser(
    id: string,
    userId: string,
  ): Promise<{
    id: string;
    type: TransactionType;
    origin: TransactionOrigin;
    transferId: string | null;
    belongsToAdmin: boolean;
  } | null>;
  updateTransactionBudgetBucketForUser(
    id: string,
    userId: string,
    budgetBucket: BudgetBucket | null,
  ): Promise<boolean>;
  findRecurringRuleClassificationTargetForUser(
    id: string,
    userId: string,
  ): Promise<{ id: string; type: TransactionType; belongsToAdmin: boolean } | null>;
  updateRecurringRuleBudgetBucketForUser(
    id: string,
    userId: string,
    budgetBucket: BudgetBucket | null,
  ): Promise<boolean>;
};

export function createBudgetRuleService(
  repository: BudgetRuleRepository,
  getToday: () => string = getCurrentDateInBrazil,
) {
  return {
    async getSettings(userId: string): Promise<BudgetRuleTargets> {
      const saved = await repository.getSettingsForUser(userId);
      return saved ?? { ...defaultBudgetRuleTargets };
    },

    async updateSettings(
      userId: string,
      input: UpdateBudgetRuleSettingsInput,
    ): Promise<BudgetRuleTargets> {
      if (!isValidBudgetRuleTargets(input)) {
        throw badRequest("Budget rule percentages must sum to 100", "invalid_budget_rule_targets");
      }
      return repository.upsertSettingsForUser(userId, input);
    },

    async getReport(userId: string, query: GetBudgetRuleReportQuery) {
      const period = query.period ?? getCurrentPeriodInBrazil();
      const historyMonths = query.historyMonths;
      const startPeriod = addMonthsToPeriod(period, -(historyMonths - 1));
      const [settings, actualEntries, recurringRules, pendingDebtInstallments] = await Promise.all([
        repository.getSettingsForUser(userId),
        repository.listActualEntriesForUser(userId, startPeriod, period),
        repository.listRecurringRulesForUser(userId, getPeriodEndDate(period)),
        query.mode === "forecast"
          ? (repository.listPendingDebtAgreementInstallmentsForUser?.(
              userId,
              startPeriod,
              period,
            ) ?? Promise.resolve([]))
          : Promise.resolve([]),
      ]);

      return calculateBudgetRuleReport({
        period,
        mode: query.mode,
        today: getToday(),
        targets: settings ?? defaultBudgetRuleTargets,
        historyMonths,
        actualEntries,
        recurringRules,
        pendingDebtInstallments,
      });
    },

    async classifyItem(userId: string, input: ClassifyBudgetRuleItemInput) {
      if (input.targetKind === "transaction") {
        const target = await repository.findTransactionClassificationTargetForUser(
          input.targetId,
          userId,
        );
        if (!target) throw notFound("Transaction not found", "TRANSACTION_NOT_FOUND");
        if (
          input.budgetBucket !== null &&
          (!target.belongsToAdmin || !canAssignBudgetBucket(target.type, target.origin))
        ) {
          throw badRequest(
            "This transaction cannot be classified under the 50/30/20 rule",
            "budget_rule_target_unsupported",
          );
        }
        await repository.updateTransactionBudgetBucketForUser(
          input.targetId,
          userId,
          input.budgetBucket,
        );
        return input;
      }

      const rule = await repository.findRecurringRuleClassificationTargetForUser(
        input.targetId,
        userId,
      );
      if (!rule) throw notFound("Recurring rule not found", "RECURRING_RULE_NOT_FOUND");
      if (
        input.budgetBucket !== null &&
        (!rule.belongsToAdmin || !canAssignBudgetBucket(rule.type, "regular"))
      ) {
        throw badRequest(
          "This recurring transaction cannot be classified under the 50/30/20 rule",
          "budget_rule_target_unsupported",
        );
      }
      await repository.updateRecurringRuleBudgetBucketForUser(
        input.targetId,
        userId,
        input.budgetBucket,
      );
      return input;
    },
  };
}

export type BudgetRuleService = ReturnType<typeof createBudgetRuleService>;
