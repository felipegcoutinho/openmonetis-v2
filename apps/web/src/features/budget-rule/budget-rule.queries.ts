import type { GetBudgetRuleReportQuery } from "@openmonetis/validators/budget-rule";
import { queryOptions } from "@tanstack/react-query";
import { getBudgetRuleReport } from "./budget-rule.api";

export const budgetRuleKeys = {
  all: ["budget-rule"] as const,
  report: (query: Partial<GetBudgetRuleReportQuery>) =>
    [...budgetRuleKeys.all, "report", query] as const,
};

export function budgetRuleReportQueryOptions(query: Partial<GetBudgetRuleReportQuery>) {
  return queryOptions({
    queryKey: budgetRuleKeys.report(query),
    queryFn: () => getBudgetRuleReport(query),
  });
}
