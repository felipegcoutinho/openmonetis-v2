import assert from "node:assert/strict";
import test from "node:test";
import {
  type BudgetRuleReportOutput,
  BudgetRuleReportOutputSchema,
  type BudgetRuleSettingsOutput,
} from "@openmonetis/validators/budget-rule";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

test("budget rule enforces admin-only ownership, propagates installments, syncs transfers, and expands recurrences", {
  skip: process.env.BUDGET_RULE_INTEGRATION_TEST !== "1",
}, async () => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const owner = await api.register();
    const stranger = await api.register();
    const checking = await api.account(owner);
    const investment = await api.data<{ id: string }>(
      await api.request("/accounts", owner, "POST", {
        name: "Reserva",
        type: "investment",
      }),
      201,
    );
    const guest = await api.data<{ id: string }>(
      await api.request("/people", owner, "POST", { name: "Convidado" }),
      201,
    );

    // Auth & validation guards
    await api.error(await api.request("/budget-rule?period=2020-01"), 401);
    await api.error(await api.request("/budget-rule/settings"), 401);
    await api.error(await api.request("/budget-rule?period=2020-01&mode=invalid", owner), 400);

    // Settings: default, custom update, invalid total, and per-user isolation
    const initialSettings = await api.data<BudgetRuleSettingsOutput>(
      await api.request("/budget-rule/settings", owner),
    );
    assert.deepEqual(initialSettings, {
      needsPercentage: 50,
      wantsPercentage: 30,
      savingsPercentage: 20,
    });

    await api.error(
      await api.request("/budget-rule/settings", owner, "PUT", {
        needsPercentage: 50,
        wantsPercentage: 30,
        savingsPercentage: 10,
      }),
      400,
    );

    const updatedSettings = await api.data<BudgetRuleSettingsOutput>(
      await api.request("/budget-rule/settings", owner, "PUT", {
        needsPercentage: 60,
        wantsPercentage: 20,
        savingsPercentage: 20,
      }),
    );
    assert.deepEqual(updatedSettings, {
      needsPercentage: 60,
      wantsPercentage: 20,
      savingsPercentage: 20,
    });

    const strangerSettings = await api.data<BudgetRuleSettingsOutput>(
      await api.request("/budget-rule/settings", stranger),
    );
    assert.deepEqual(strangerSettings, {
      needsPercentage: 50,
      wantsPercentage: 30,
      savingsPercentage: 20,
    });

    // Income base (R$ 1000) settled into checking so transfer balance checks pass
    const income = await api.data<TransactionOutput>(
      await api.request("/transactions", owner, "POST", {
        type: "income",
        condition: "single",
        paymentMethod: "pix",
        name: "Salário",
        amount: 1000,
        purchaseDate: "2020-01-05",
        personId: owner.personId,
        accountId: checking.id,
        categoryId: owner.incomeCategoryId,
        isSettled: true,
      }),
      201,
    );

    // Income cannot be classified
    await api.error(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "transaction",
        targetId: income.recordId,
        budgetBucket: "savings",
      }),
      400,
    );

    // Split expense: admin share R$ 120, guest share R$ 80
    const splitExpense = await api.expense(owner, {
      name: "Mercado dividido",
      amount: 200,
      accountId: checking.id,
      purchaseDate: "2020-01-06",
      splitShares: [
        { personId: owner.personId, amount: 120 },
        { personId: guest.id, amount: 80 },
      ],
    });

    // External-only expense: must be excluded from report and rejected by classify
    const externalExpense = await api.expense(owner, {
      name: "Gasto só do convidado",
      amount: 300,
      accountId: checking.id,
      personId: guest.id,
      purchaseDate: "2020-01-07",
    });
    await api.error(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "transaction",
        targetId: externalExpense.recordId,
        budgetBucket: "needs",
      }),
      400,
    );

    // Stranger cannot classify owner's transaction
    await api.error(
      await api.request("/budget-rule/classify", stranger, "PATCH", {
        targetKind: "transaction",
        targetId: splitExpense.recordId,
        budgetBucket: "needs",
      }),
      404,
    );

    // Classify split expense as needs -> counts only admin's R$ 120
    await api.data(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "transaction",
        targetId: splitExpense.recordId,
        budgetBucket: "needs",
      }),
    );

    // Transfer to investment account (R$ 200) -> classified as savings once (not double-counted)
    const transfer = await api.data<TransactionOutput>(
      await api.request("/transactions", owner, "POST", {
        type: "transfer",
        condition: "single",
        paymentMethod: "bank_transfer",
        name: "Aporte Reserva",
        amount: 200,
        purchaseDate: "2020-01-08",
        personId: owner.personId,
        sourceAccountId: checking.id,
        destinationAccountId: investment.id,
        isSettled: true,
      }),
      201,
    );
    await api.data(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "transaction",
        targetId: transfer.recordId,
        budgetBucket: "savings",
      }),
    );

    // 3x Installment purchase (R$ 300 total -> R$ 100/month across 2020-01, 2020-02, 2020-03)
    const installment = await api.data<TransactionOutput>(
      await api.request("/transactions", owner, "POST", {
        type: "expense",
        condition: "installment",
        installmentCount: 3,
        paymentMethod: "pix",
        name: "Curso",
        amount: 300,
        purchaseDate: "2020-01-10",
        personId: owner.personId,
        accountId: checking.id,
        categoryId: owner.expenseCategoryId,
        isSettled: false,
      }),
      201,
    );

    // Classifying installment #1 via /budget-rule/classify propagates to all 3 installments
    await api.data(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "transaction",
        targetId: installment.recordId,
        budgetBucket: "wants",
      }),
    );

    // Recurring monthly expense (R$ 80): absent in actual before settlement, present in forecast
    const recurrence = await api.data<TransactionOutput>(
      await api.request("/transactions", owner, "POST", {
        type: "expense",
        condition: "recurring",
        recurrenceFrequency: "monthly",
        name: "Internet",
        amount: 80,
        purchaseDate: "2020-01-12",
        paymentMethod: "pix",
        personId: owner.personId,
        accountId: checking.id,
        categoryId: owner.expenseCategoryId,
      }),
      201,
    );
    assert.ok(recurrence.recurringRuleId);
    await api.data(
      await api.request("/budget-rule/classify", owner, "PATCH", {
        targetKind: "recurringRule",
        targetId: recurrence.recurringRuleId,
        budgetBucket: "needs",
      }),
    );

    const readReport = async (period: string, mode: "actual" | "forecast" = "actual") => {
      const response = await api.request(`/budget-rule?period=${period}&mode=${mode}`, owner);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const report = await api.data<BudgetRuleReportOutput>(response);
      assert.equal(BudgetRuleReportOutputSchema.safeParse(report).success, true);
      return report;
    };

    const janActual = await readReport("2020-01", "actual");
    assert.equal(janActual.incomeAmount, 1000);
    assert.equal(janActual.buckets.find((b) => b.bucket === "needs")?.actualAmount, 120);
    assert.equal(janActual.buckets.find((b) => b.bucket === "wants")?.actualAmount, 100);
    assert.equal(janActual.buckets.find((b) => b.bucket === "savings")?.actualAmount, 200);
    assert.equal(janActual.unclassifiedAmount, 0);
    assert.equal(janActual.unallocatedBalanceAmount, 580);
    assert.ok(janActual.items.some((item) => item.type === "income" && item.name === "Salário"));
    assert.equal(
      janActual.items.some((item) => item.name === "Gasto só do convidado"),
      false,
    );

    // Forecast includes the recurring Internet (R$ 80) in needs -> 120 + 80 = 200
    const janForecast = await readReport("2020-01", "forecast");
    assert.equal(janForecast.buckets.find((b) => b.bucket === "needs")?.actualAmount, 200);

    // Installment classification propagated to February and March
    const febActual = await readReport("2020-02", "actual");
    const marActual = await readReport("2020-03", "actual");
    assert.equal(febActual.buckets.find((b) => b.bucket === "wants")?.actualAmount, 100);
    assert.equal(marActual.buckets.find((b) => b.bucket === "wants")?.actualAmount, 100);

    // Settling the recurring occurrence with adjusted amount (R$ 75) reflects in actual mode
    await api.data(
      await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
        recurringRuleId: recurrence.recurringRuleId,
        purchaseDate: "2020-01-12",
        isSettled: true,
        settledAmount: 75,
        settledDate: "2020-01-12",
        accountId: checking.id,
      }),
    );
    const janSettled = await readReport("2020-01", "actual");
    assert.equal(janSettled.buckets.find((b) => b.bucket === "needs")?.actualAmount, 195);

    // Bulk classification endpoint works, rejects external-only records, and propagates installment series
    const bulkTarget = await api.expense(owner, {
      name: "Jantar",
      amount: 50,
      accountId: checking.id,
      purchaseDate: "2020-01-14",
    });
    await api.data(
      await api.request("/transactions/bulk/budget-bucket", owner, "PATCH", {
        ids: [bulkTarget.recordId],
        budgetBucket: "wants",
      }),
    );
    const janAfterBulk = await readReport("2020-01", "actual");
    assert.equal(janAfterBulk.buckets.find((b) => b.bucket === "wants")?.actualAmount, 150);

    const bulkExternalRes = await api.request("/transactions/bulk/budget-bucket", owner, "PATCH", {
      ids: [externalExpense.recordId],
      budgetBucket: "needs",
    });
    assert.equal(bulkExternalRes.status, 400);

    await api.data(
      await api.request("/transactions/bulk/budget-bucket", owner, "PATCH", {
        ids: [installment.recordId],
        budgetBucket: "needs",
      }),
    );
    const febAfterBulkInstallment = await readReport("2020-02", "actual");
    assert.equal(
      febAfterBulkInstallment.buckets.find((b) => b.bucket === "needs")?.actualAmount,
      100,
    );
    assert.equal(
      febAfterBulkInstallment.buckets.find((b) => b.bucket === "wants")?.actualAmount,
      0,
    );
  });
});
