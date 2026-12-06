import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import type {
  BudgetRuleItemOutput,
  ClassifyBudgetRuleItemInput,
  UpdateBudgetRuleSettingsInput,
} from "@openmonetis/validators/budget-rule";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshFinancialQueries } from "@/lib/financial-query-invalidation";
import {
  bulkClassifyTransactionsBudgetBucket,
  classifyBudgetRuleItem,
  updateBudgetRuleSettings,
} from "./budget-rule.api";

export function useUpdateBudgetRuleSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateBudgetRuleSettingsInput) => updateBudgetRuleSettings(input),
    onSuccess: () => refreshFinancialQueries(queryClient),
  });
}

export function useClassifyBudgetRuleItemMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClassifyBudgetRuleItemInput) => classifyBudgetRuleItem(input),
    onSuccess: () => refreshFinancialQueries(queryClient),
  });
}

/**
 * Applies explicit user-confirmed suggestions in batch: single non-transfer expenses go through
 * the bulk transaction endpoint per bucket, while installments, transfers and recurring rules use
 * `/budget-rule/classify` so series/pair propagation stays consistent.
 */
export function useApplyBudgetRuleSuggestionsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (items: readonly BudgetRuleItemOutput[]) => {
      const seenTargets = new Set<string>();
      const bulkByBucket = new Map<BudgetBucket, string[]>();
      const directCalls: ClassifyBudgetRuleItemInput[] = [];

      for (const item of items) {
        if (
          !item.editable ||
          item.targetKind === "pendingDebt" ||
          item.budgetBucket !== null ||
          item.suggestedBucket === null
        ) {
          continue;
        }
        const dedupeKey = `${item.targetKind}:${item.targetId}`;
        if (seenTargets.has(dedupeKey)) continue;
        seenTargets.add(dedupeKey);

        const canUseBulk =
          item.targetKind === "transaction" &&
          item.condition === "single" &&
          item.type !== "transfer";
        if (canUseBulk) {
          const list = bulkByBucket.get(item.suggestedBucket) ?? [];
          list.push(item.targetId);
          bulkByBucket.set(item.suggestedBucket, list);
        } else {
          directCalls.push({
            targetKind: item.targetKind,
            targetId: item.targetId,
            budgetBucket: item.suggestedBucket,
          });
        }
      }

      const requests: Promise<unknown>[] = [];
      for (const [budgetBucket, ids] of bulkByBucket) {
        if (ids.length > 0) {
          requests.push(bulkClassifyTransactionsBudgetBucket({ ids, budgetBucket }));
        }
      }
      for (const input of directCalls) {
        requests.push(classifyBudgetRuleItem(input));
      }

      await Promise.all(requests);
      return seenTargets.size;
    },
    onSuccess: () => refreshFinancialQueries(queryClient),
  });
}
