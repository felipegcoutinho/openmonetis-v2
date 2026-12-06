import assert from "node:assert/strict";
import test from "node:test";
import { defaultBudgetRuleTargets } from "@openmonetis/domain/budget-rule";
import { GetBudgetRuleReportQuerySchema } from "@openmonetis/validators/budget-rule";
import { type BudgetRuleRepository, createBudgetRuleService } from "./budget-rule.service";

function createRepositoryStub(overrides: Partial<BudgetRuleRepository> = {}): BudgetRuleRepository {
  return {
    getSettingsForUser: async () => null,
    upsertSettingsForUser: async (_userId, targets) => targets,
    listActualEntriesForUser: async () => [],
    listRecurringRulesForUser: async () => [],
    listPendingDebtAgreementInstallmentsForUser: async () => [],
    findTransactionClassificationTargetForUser: async () => null,
    updateTransactionBudgetBucketForUser: async () => true,
    findRecurringRuleClassificationTargetForUser: async () => null,
    updateRecurringRuleBudgetBucketForUser: async () => true,
    ...overrides,
  };
}

test("getSettings returns default 50/30/20 when user has no saved customization", async () => {
  const service = createBudgetRuleService(createRepositoryStub());
  const settings = await service.getSettings("user-1");
  assert.deepEqual(settings, defaultBudgetRuleTargets);
});

test("updateSettings persists valid custom percentages and rejects invalid totals", async () => {
  let saved: unknown = null;
  const service = createBudgetRuleService(
    createRepositoryStub({
      upsertSettingsForUser: async (_userId, targets) => {
        saved = targets;
        return targets;
      },
    }),
  );

  const result = await service.updateSettings("user-1", {
    needsPercentage: 60,
    wantsPercentage: 20,
    savingsPercentage: 20,
  });
  assert.deepEqual(result, { needsPercentage: 60, wantsPercentage: 20, savingsPercentage: 20 });
  assert.deepEqual(saved, result);

  await assert.rejects(
    () =>
      service.updateSettings("user-1", {
        needsPercentage: 50,
        wantsPercentage: 30,
        savingsPercentage: 15,
      }),
    { code: "invalid_budget_rule_targets" },
  );
});

test("classifyItem updates owned admin expense/transfer and rejects income, external or missing items", async () => {
  const updates: Array<{ id: string; bucket: string | null }> = [];
  const service = createBudgetRuleService(
    createRepositoryStub({
      findTransactionClassificationTargetForUser: async (id) => {
        if (id === "tx-exp")
          return { id, type: "expense", origin: "regular", transferId: null, belongsToAdmin: true };
        if (id === "tx-debt")
          return {
            id,
            type: "expense",
            origin: "debtPayment",
            transferId: null,
            belongsToAdmin: true,
          };
        if (id === "tx-ext")
          return {
            id,
            type: "expense",
            origin: "regular",
            transferId: null,
            belongsToAdmin: false,
          };
        if (id === "tx-inc")
          return { id, type: "income", origin: "regular", transferId: null, belongsToAdmin: true };
        return null;
      },
      updateTransactionBudgetBucketForUser: async (id, _userId, bucket) => {
        updates.push({ id, bucket });
        return true;
      },
    }),
  );

  await service.classifyItem("user-1", {
    targetKind: "transaction",
    targetId: "tx-exp",
    budgetBucket: "needs",
  });
  await service.classifyItem("user-1", {
    targetKind: "transaction",
    targetId: "tx-debt",
    budgetBucket: "savings",
  });
  assert.deepEqual(updates, [
    { id: "tx-exp", bucket: "needs" },
    { id: "tx-debt", bucket: "savings" },
  ]);

  await assert.rejects(
    () =>
      service.classifyItem("user-1", {
        targetKind: "transaction",
        targetId: "tx-ext",
        budgetBucket: "needs",
      }),
    { code: "budget_rule_target_unsupported" },
  );

  await assert.rejects(
    () =>
      service.classifyItem("user-1", {
        targetKind: "transaction",
        targetId: "tx-inc",
        budgetBucket: "savings",
      }),
    { code: "budget_rule_target_unsupported" },
  );

  await assert.rejects(
    () =>
      service.classifyItem("user-1", {
        targetKind: "transaction",
        targetId: "tx-missing",
        budgetBucket: "wants",
      }),
    { code: "TRANSACTION_NOT_FOUND" },
  );
});

test("GetBudgetRuleReportQuerySchema rejects booleans and blank strings for historyMonths", () => {
  assert.equal(GetBudgetRuleReportQuerySchema.safeParse({ historyMonths: "6" }).success, true);
  assert.equal(GetBudgetRuleReportQuerySchema.safeParse({ historyMonths: 12 }).success, true);
  assert.equal(GetBudgetRuleReportQuerySchema.safeParse({ historyMonths: true }).success, false);
  assert.equal(GetBudgetRuleReportQuerySchema.safeParse({ historyMonths: "   " }).success, false);
  assert.equal(GetBudgetRuleReportQuerySchema.safeParse({ historyMonths: "1.5" }).success, false);
});
