import type { CategoryTrendsRepository } from "../services/category-trends.service";
import { financialDistributionRepository } from "./financial-distribution.repository";

/** The same reading as the financial distribution, so both reports agree on what counts. */
export const categoryTrendsRepository: CategoryTrendsRepository = {
  listCategoriesForUser: financialDistributionRepository.listCategoriesForUser,
  listActualEntriesForUser: financialDistributionRepository.listActualEntriesForUser,
  listRecurringRulesForUser: financialDistributionRepository.listRecurringRulesForUser,
};
