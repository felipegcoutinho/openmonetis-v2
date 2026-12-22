import assert from "node:assert/strict";
import test from "node:test";
import {
  type BudgetRuleRecurringEntry,
  calculateBudgetRuleReport,
  canAssignBudgetBucket,
  defaultBudgetRuleTargets,
  isValidBudgetRuleTargets,
  suggestBudgetBucket,
} from "./budget-rule";

test("validates that budget rule targets are integers 0..100 summing to 100", () => {
  assert.equal(isValidBudgetRuleTargets(defaultBudgetRuleTargets), true);
  assert.equal(
    isValidBudgetRuleTargets({ needsPercentage: 60, wantsPercentage: 20, savingsPercentage: 20 }),
    true,
  );
  assert.equal(
    isValidBudgetRuleTargets({ needsPercentage: 50, wantsPercentage: 30, savingsPercentage: 10 }),
    false,
  );
  assert.equal(
    isValidBudgetRuleTargets({
      needsPercentage: 50.5,
      wantsPercentage: 29.5,
      savingsPercentage: 20,
    }),
    false,
  );
  assert.equal(
    isValidBudgetRuleTargets({ needsPercentage: -10, wantsPercentage: 60, savingsPercentage: 50 }),
    false,
  );
});

test("canAssignBudgetBucket allows regular expenses and transfers, rejects income and system origins", () => {
  assert.equal(canAssignBudgetBucket("expense", "regular"), true);
  assert.equal(canAssignBudgetBucket("expense", "debtPayment"), true);
  assert.equal(canAssignBudgetBucket("transfer", "regular"), true);
  assert.equal(canAssignBudgetBucket("income", "regular"), false);
  assert.equal(canAssignBudgetBucket("expense", "invoicePayment"), false);
  assert.equal(canAssignBudgetBucket("expense", "recordedDebtPayment"), false);
  assert.equal(canAssignBudgetBucket("expense", "accountBalanceAdjustment"), false);
  assert.equal(canAssignBudgetBucket("expense", "personSettlement"), false);
});

test("suggestBudgetBucket provides helpful non-binding suggestions for categories and reserve transfers", () => {
  assert.equal(suggestBudgetBucket({ type: "expense", categoryName: "Moradia" }), "needs");
  assert.equal(suggestBudgetBucket({ type: "expense", categoryName: "Restaurantes" }), "wants");
  assert.equal(
    suggestBudgetBucket({ type: "expense", categoryName: "Outras", parentCategoryName: "Saúde" }),
    "needs",
  );
  assert.equal(
    suggestBudgetBucket({ type: "expense", origin: "debtPayment", categoryName: "Acordo" }),
    "savings",
  );
  assert.equal(
    suggestBudgetBucket({ type: "transfer", destinationAccountType: "investment" }),
    "savings",
  );
  assert.equal(suggestBudgetBucket({ type: "transfer", destinationAccountType: "checking" }), null);
  assert.equal(suggestBudgetBucket({ type: "income", categoryName: "Salário" }), null);
});

test("calculateBudgetRuleReport counts only marked savings, separates unallocated balance and unclassified expenses", () => {
  const report = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 2,
    actualEntries: [
      {
        id: "inc-1",
        recordId: "inc-1",
        name: "Salário",
        date: "2026-10-05",
        period: "2026-10",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 5000,
        budgetBucket: null,
        categoryId: "cat-sal",
        categoryName: "Salário",
        categoryIcon: "wallet",
      },
      {
        id: "exp-needs",
        recordId: "exp-needs",
        name: "Aluguel",
        date: "2026-10-06",
        period: "2026-10",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -2600,
        budgetBucket: "needs",
        categoryId: "cat-home",
        categoryName: "Moradia",
        categoryIcon: "home",
      },
      {
        id: "exp-wants",
        recordId: "exp-wants",
        name: "Restaurante",
        date: "2026-10-08",
        period: "2026-10",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -1000,
        budgetBucket: "wants",
        categoryId: "cat-rest",
        categoryName: "Restaurantes",
        categoryIcon: "utensils",
      },
      {
        id: "exp-unclassified",
        recordId: "exp-unclassified",
        name: "Farmácia",
        date: "2026-10-09",
        period: "2026-10",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -200,
        budgetBucket: null,
        categoryId: "cat-health",
        categoryName: "Saúde",
        categoryIcon: "heart-pulse",
      },
      // Marked savings transfer: only the outgoing negative leg counts
      {
        id: "tr-out",
        recordId: "tr-out",
        name: "Aporte Tesouro",
        date: "2026-10-10",
        period: "2026-10",
        type: "transfer",
        origin: "regular",
        condition: "single",
        amount: -800,
        budgetBucket: "savings",
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        destinationAccountType: "investment",
      },
      {
        id: "tr-in",
        recordId: "tr-in",
        name: "Aporte Tesouro",
        date: "2026-10-10",
        period: "2026-10",
        type: "transfer",
        origin: "regular",
        condition: "single",
        amount: 800,
        budgetBucket: "savings",
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        destinationAccountType: "investment",
      },
      // Unmarked regular transfer between checking accounts must not enter unclassified expenses
      {
        id: "tr-plain",
        recordId: "tr-plain",
        name: "Mover saldo",
        date: "2026-10-11",
        period: "2026-10",
        type: "transfer",
        origin: "regular",
        condition: "single",
        amount: -300,
        budgetBucket: null,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        destinationAccountType: "checking",
      },
      // Refund reduces its original bucket
      {
        id: "ref-1",
        recordId: "ref-1",
        name: "Estorno restaurante",
        date: "2026-10-12",
        period: "2026-10",
        type: "income",
        origin: "refund",
        condition: "single",
        amount: 100,
        budgetBucket: "wants",
        categoryId: "cat-rest",
        categoryName: "Restaurantes",
        categoryIcon: "utensils",
      },
    ],
    recurringRules: [],
  });

  assert.equal(report.incomeAmount, 5000);
  const needs = report.buckets.find((b) => b.bucket === "needs");
  const wants = report.buckets.find((b) => b.bucket === "wants");
  const savings = report.buckets.find((b) => b.bucket === "savings");

  assert.equal(needs?.actualAmount, 2600);
  assert.equal(needs?.actualPercentage, 52);
  assert.equal(needs?.targetAmount, 2500);
  assert.equal(needs?.differenceAmount, -100);
  assert.equal(needs?.status, "overTarget");

  assert.equal(wants?.actualAmount, 900);
  assert.equal(wants?.actualPercentage, 18);
  assert.equal(wants?.status, "onTrack");

  // Only the R$ 800 explicitly marked as savings counts — the R$ 500 unallocated stays separate
  assert.equal(savings?.actualAmount, 800);
  assert.equal(savings?.actualPercentage, 16);
  assert.equal(savings?.targetAmount, 1000);
  assert.equal(savings?.differenceAmount, -200);
  assert.equal(savings?.status, "nearTarget");

  assert.equal(report.unclassifiedAmount, 200);
  assert.equal(report.unclassifiedCount, 1);
  assert.equal(report.unallocatedBalanceAmount, 500);
  assert.equal(report.unallocatedBalancePercentage, 10);
  assert.equal(report.history.length, 2);
});

test("calculateBudgetRuleReport handles zero income without NaN percentages", () => {
  const report = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [
      {
        id: "exp-1",
        recordId: "exp-1",
        name: "Mercado",
        date: "2026-10-05",
        period: "2026-10",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -400,
        budgetBucket: "needs",
        categoryId: "cat-market",
        categoryName: "Mercado",
        categoryIcon: "shopping-basket",
      },
    ],
    recurringRules: [],
  });

  assert.equal(report.incomeAmount, 0);
  assert.equal(report.buckets[0]?.actualPercentage, null);
  assert.equal(report.buckets[0]?.status, "noIncome");
  assert.equal(report.unallocatedBalanceAmount, -400);
  assert.equal(report.unallocatedBalancePercentage, null);
});

test("calculateBudgetRuleReport expands recurrences by mode, honors settlement overrides, hidden accounts and pending debts", () => {
  const recurringRules: BudgetRuleRecurringEntry[] = [
    {
      id: "rule-salary",
      name: "Salário mensal",
      type: "income" as const,
      amount: 4000,
      budgetBucket: null,
      categoryId: "cat-sal",
      categoryName: "Salário",
      categoryIcon: "wallet",
      anchorDate: "2026-08-05",
      startDate: "2026-08-05",
      endDate: null,
      configuredEndDate: null,
      frequency: "monthly" as const,
      paymentMethod: "pix" as const,
      dueDate: null,
      status: "active" as const,
      isSettled: false,
      occurrenceOverrides: {
        "2026-10-05": { isSettled: true, amount: "4200.00" },
      },
      card: null,
    },
    {
      id: "rule-rent",
      name: "Aluguel",
      type: "expense" as const,
      amount: -2000,
      budgetBucket: "needs" as const,
      categoryId: "cat-home",
      categoryName: "Moradia",
      categoryIcon: "home",
      anchorDate: "2026-08-10",
      startDate: "2026-08-10",
      endDate: null,
      configuredEndDate: null,
      frequency: "monthly" as const,
      paymentMethod: "boleto" as const,
      dueDate: "2026-08-10",
      status: "active" as const,
      isSettled: false,
      occurrenceOverrides: {
        "2026-10-10": { isSettled: true, amount: "-1950.00" },
      },
      card: null,
    },
    {
      id: "rule-streaming",
      name: "Streaming",
      type: "expense" as const,
      amount: -100,
      budgetBucket: "wants" as const,
      categoryId: "cat-sub",
      categoryName: "Assinaturas",
      categoryIcon: "repeat",
      anchorDate: "2026-08-15",
      startDate: "2026-08-15",
      endDate: null,
      configuredEndDate: null,
      frequency: "monthly" as const,
      paymentMethod: "credit_card" as const,
      dueDate: null,
      status: "active" as const,
      isSettled: null,
      card: null,
    },
    {
      id: "rule-savings-transfer",
      name: "Aporte mensal",
      type: "transfer" as const,
      amount: -800,
      budgetBucket: "savings" as const,
      categoryId: null,
      categoryName: null,
      categoryIcon: null,
      destinationAccountType: "investment" as const,
      anchorDate: "2026-08-20",
      startDate: "2026-08-20",
      endDate: null,
      configuredEndDate: null,
      frequency: "monthly" as const,
      paymentMethod: "bank_transfer" as const,
      dueDate: null,
      status: "active" as const,
      isSettled: false,
      card: null,
    },
    {
      id: "rule-hidden-settled",
      name: "Baixado em conta oculta",
      type: "expense" as const,
      amount: -300,
      budgetBucket: "wants" as const,
      categoryId: "cat-sub",
      categoryName: "Assinaturas",
      categoryIcon: "repeat",
      anchorDate: "2026-08-22",
      startDate: "2026-08-22",
      endDate: null,
      configuredEndDate: null,
      frequency: "monthly" as const,
      paymentMethod: "pix" as const,
      dueDate: null,
      status: "active" as const,
      isSettled: false,
      excludeFromBalance: false,
      occurrenceOverrides: {
        "2026-10-22": { isSettled: true, amount: "-300.00" },
      },
      occurrenceAccountExclusions: {
        "2026-10-22": true,
      },
      card: null,
    },
  ];

  const pendingDebtInstallments = [
    {
      id: "debt-1",
      name: "Acordo Banco",
      categoryId: "cat-debt",
      categoryName: "Dívidas",
      categoryIcon: "receipt",
      recordedAsExpense: false,
      amount: "250.00",
      dueDate: "2026-10-25",
    },
    {
      id: "debt-recorded",
      name: "Acordo já lançado",
      categoryId: "cat-debt",
      categoryName: "Dívidas",
      categoryIcon: "receipt",
      recordedAsExpense: true,
      amount: "500.00",
      dueDate: "2026-10-26",
    },
  ];

  const actual = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [],
    recurringRules,
    pendingDebtInstallments,
  });

  // Actual mode includes only settled occurrences with their settled override amounts and excludes hidden accounts
  assert.equal(actual.incomeAmount, 4200);
  assert.equal(actual.buckets.find((b) => b.bucket === "needs")?.actualAmount, 1950);
  assert.equal(actual.buckets.find((b) => b.bucket === "wants")?.actualAmount, 0);
  assert.equal(actual.buckets.find((b) => b.bucket === "savings")?.actualAmount, 0);
  assert.equal(actual.unclassifiedAmount, 0);
  assert.ok(actual.items.some((item) => item.type === "income" && item.name === "Salário mensal"));

  // A card purchase counts from its date on: the invoice settles it, so it is never confirmed.
  const afterCardPurchase = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "actual",
    today: "2026-10-31",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [],
    recurringRules,
    pendingDebtInstallments,
  });
  assert.equal(afterCardPurchase.buckets.find((b) => b.bucket === "wants")?.actualAmount, 100);

  const forecast = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "forecast",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [],
    recurringRules,
    pendingDebtInstallments,
  });

  // Forecast includes unsettled recurrences (card streaming + recurring transfer) and unrecorded pending debt installments
  assert.equal(forecast.incomeAmount, 4200);
  assert.equal(forecast.buckets.find((b) => b.bucket === "needs")?.actualAmount, 1950);
  assert.equal(forecast.buckets.find((b) => b.bucket === "wants")?.actualAmount, 100);
  assert.equal(forecast.buckets.find((b) => b.bucket === "savings")?.actualAmount, 800);
  assert.equal(forecast.unclassifiedAmount, 250);
  const debtItem = forecast.items.find((item) => item.targetKind === "pendingDebt");
  assert.equal(debtItem?.editable, false);
  assert.equal(debtItem?.suggestedBucket, "savings");
});

test("calculateBudgetRuleReport counts each installment only in its own period across history", () => {
  const report = calculateBudgetRuleReport({
    period: "2026-10",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 3,
    actualEntries: [
      {
        id: "inc-aug",
        recordId: "inc-aug",
        name: "Salário",
        date: "2026-08-05",
        period: "2026-08",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 3000,
        budgetBucket: null,
        categoryId: "cat-sal",
        categoryName: "Salário",
        categoryIcon: "wallet",
      },
      {
        id: "inc-sep",
        recordId: "inc-sep",
        name: "Salário",
        date: "2026-09-05",
        period: "2026-09",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 3000,
        budgetBucket: null,
        categoryId: "cat-sal",
        categoryName: "Salário",
        categoryIcon: "wallet",
      },
      {
        id: "inc-oct",
        recordId: "inc-oct",
        name: "Salário",
        date: "2026-10-05",
        period: "2026-10",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 3000,
        budgetBucket: null,
        categoryId: "cat-sal",
        categoryName: "Salário",
        categoryIcon: "wallet",
      },
      {
        id: "inst-1",
        recordId: "inst-1",
        name: "Notebook 3x",
        date: "2026-08-12",
        period: "2026-08",
        type: "expense",
        origin: "regular",
        condition: "installment",
        amount: -600,
        budgetBucket: "wants",
        categoryId: "cat-shop",
        categoryName: "Compras",
        categoryIcon: "shopping-bag",
      },
      {
        id: "inst-2",
        recordId: "inst-2",
        name: "Notebook 3x",
        date: "2026-08-12",
        period: "2026-09",
        type: "expense",
        origin: "regular",
        condition: "installment",
        amount: -600,
        budgetBucket: "wants",
        categoryId: "cat-shop",
        categoryName: "Compras",
        categoryIcon: "shopping-bag",
      },
      {
        id: "inst-3",
        recordId: "inst-3",
        name: "Notebook 3x",
        date: "2026-08-12",
        period: "2026-10",
        type: "expense",
        origin: "regular",
        condition: "installment",
        amount: -600,
        budgetBucket: "wants",
        categoryId: "cat-shop",
        categoryName: "Compras",
        categoryIcon: "shopping-bag",
      },
    ],
    recurringRules: [],
  });

  assert.equal(report.buckets.find((b) => b.bucket === "wants")?.actualAmount, 600);
  assert.equal(report.buckets.find((b) => b.bucket === "wants")?.actualPercentage, 20);
  assert.deepEqual(
    report.history.map((point) => [point.period, point.wantsAmount, point.wantsPercentage]),
    [
      ["2026-08", 600, 20],
      ["2026-09", 600, 20],
      ["2026-10", 600, 20],
    ],
  );
  const installmentItem = report.items.find((item) => item.id === "inst-3");
  assert.equal(installmentItem?.condition, "installment");
});

test("calculateBudgetRuleReport normalizes -0 percentages, ignores non-finite pending debts and marks debtPayment editable", () => {
  const report = calculateBudgetRuleReport({
    period: "2026-06",
    mode: "forecast",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [
      {
        id: "inc",
        recordId: "inc",
        name: "Salário",
        date: "2026-06-01",
        period: "2026-06",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 1000,
        budgetBucket: null,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      {
        id: "exp",
        recordId: "exp",
        name: "Despesa centavo extra",
        date: "2026-06-02",
        period: "2026-06",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -1000.01,
        budgetBucket: "needs",
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      {
        id: "debt-paid",
        recordId: "debt-paid",
        name: "Parcela paga de acordo",
        date: "2026-06-03",
        period: "2026-06",
        type: "expense",
        origin: "debtPayment",
        condition: "single",
        amount: -100,
        budgetBucket: null,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
    ],
    recurringRules: [],
    pendingDebtInstallments: [
      {
        id: "bad-debt",
        name: "Acordo inválido",
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        recordedAsExpense: false,
        amount: "NaN",
        dueDate: "2026-06-10",
      },
    ],
  });

  assert.equal(Number.isFinite(report.unclassifiedAmount), true);
  assert.equal(report.unclassifiedAmount, 100);
  assert.equal(Object.is(report.unallocatedBalancePercentage, -0), false);
  const debtPaidItem = report.items.find((item) => item.id === "debt-paid");
  assert.equal(debtPaidItem?.editable, true);
  assert.equal(debtPaidItem?.suggestedBucket, "savings");

  const tinyDeficit = calculateBudgetRuleReport({
    period: "2026-06",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: 1,
    actualEntries: [
      {
        id: "inc",
        recordId: "inc",
        name: "Salário",
        date: "2026-06-01",
        period: "2026-06",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 1000,
        budgetBucket: null,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      {
        id: "exp",
        recordId: "exp",
        name: "Despesa centavo extra",
        date: "2026-06-02",
        period: "2026-06",
        type: "expense",
        origin: "regular",
        condition: "single",
        amount: -1000.01,
        budgetBucket: "needs",
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
    ],
    recurringRules: [],
  });
  assert.equal(Object.is(tinyDeficit.unallocatedBalancePercentage, 0), true);

  const malformedHistory = calculateBudgetRuleReport({
    period: "2026-06",
    mode: "actual",
    today: "2026-09-30",
    targets: defaultBudgetRuleTargets,
    historyMonths: Number.NaN,
    actualEntries: [
      {
        id: "inc",
        recordId: "inc",
        name: "Salário",
        date: "2026-06-01",
        period: "2026-06",
        type: "income",
        origin: "regular",
        condition: "single",
        amount: 2000,
        budgetBucket: null,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
    ],
    recurringRules: [],
  });
  assert.equal(malformedHistory.history.length, 6);
  assert.equal(malformedHistory.incomeAmount, 2000);
});
