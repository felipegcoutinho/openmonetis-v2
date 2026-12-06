import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import type {
  BudgetRuleReportOutput,
  BudgetRuleSettingsOutput,
  ClassifyBudgetRuleItemInput,
  ClassifyBudgetRuleItemOutput,
  GetBudgetRuleReportQuery,
  UpdateBudgetRuleSettingsInput,
} from "@openmonetis/validators/budget-rule";
import { requestApi } from "@/lib/api-client";

export function getBudgetRuleReport(query: Partial<GetBudgetRuleReportQuery>) {
  const params = new URLSearchParams();
  if (query.period) params.set("period", query.period);
  if (query.mode) params.set("mode", query.mode);
  if (query.historyMonths !== undefined) params.set("historyMonths", String(query.historyMonths));
  const suffix = params.size ? `?${params}` : "";
  return requestApi<BudgetRuleReportOutput>(`/budget-rule${suffix}`, undefined, {
    useResponseMessage: true,
  });
}

export function getBudgetRuleSettings() {
  return requestApi<BudgetRuleSettingsOutput>("/budget-rule/settings", undefined, {
    useResponseMessage: true,
  });
}

export function updateBudgetRuleSettings(input: UpdateBudgetRuleSettingsInput) {
  return requestApi<BudgetRuleSettingsOutput>("/budget-rule/settings", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function classifyBudgetRuleItem(input: ClassifyBudgetRuleItemInput) {
  return requestApi<ClassifyBudgetRuleItemOutput>("/budget-rule/classify", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function bulkClassifyTransactionsBudgetBucket(input: {
  ids: string[];
  budgetBucket: BudgetBucket | null;
}) {
  return requestApi<{ updatedCount: number }>("/transactions/bulk/budget-bucket", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
