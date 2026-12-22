import {
  calculateFinancialDistribution,
  compareFinancialDistribution,
  type FinancialDistributionPendingDebtInstallment,
  getPreviousDistributionPeriod,
} from "@openmonetis/domain/financial-distribution";
import { getPeriodEndDate } from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import type { ListFinancialDistributionQuery } from "@openmonetis/validators/financial-distribution";
import type { CategoryTrendsRepository } from "./category-trends.service";

export type FinancialDistributionRepository = CategoryTrendsRepository & {
  listPendingDebtAgreementInstallmentsForUser?(
    userId: string,
    startPeriod: string,
    endPeriod: string,
    personScope?: string,
  ): Promise<FinancialDistributionPendingDebtInstallment[]>;
};

export function createFinancialDistributionService(
  repository: FinancialDistributionRepository,
  getToday: () => string = getCurrentDateInBrazil,
) {
  return {
    async list(userId: string, query: ListFinancialDistributionQuery) {
      const previousPeriod = getPreviousDistributionPeriod(query.period);
      const [categories, actualEntries, recurringRules, pendingDebtInstallments] =
        await Promise.all([
          repository.listCategoriesForUser(userId),
          repository.listActualEntriesForUser(
            userId,
            previousPeriod,
            query.period,
            [],
            query.personScope,
          ),
          repository.listRecurringRulesForUser(
            userId,
            getPeriodEndDate(query.period),
            [],
            query.personScope,
          ),
          query.mode === "forecast"
            ? (repository.listPendingDebtAgreementInstallmentsForUser?.(
                userId,
                previousPeriod,
                query.period,
                query.personScope,
              ) ?? Promise.resolve([]))
            : Promise.resolve([]),
        ]);
      const today = getToday();
      const calculate = (period: string) =>
        calculateFinancialDistribution({
          mode: query.mode,
          today,
          period,
          categories,
          actualEntries,
          recurringRules,
          pendingDebtInstallments,
        });
      const current = calculate(query.period);
      const previous = calculate(previousPeriod);
      return { ...current, ...compareFinancialDistribution(current, previous) };
    },
  };
}

export type FinancialDistributionService = ReturnType<typeof createFinancialDistributionService>;
