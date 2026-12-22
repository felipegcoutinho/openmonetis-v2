import assert from "node:assert/strict";
import test from "node:test";
import { invoicePaymentCategoryName } from "@openmonetis/domain/categories";
import type { DashboardBillsOutput } from "@openmonetis/validators/bills";
import type { BudgetOverviewOutput } from "@openmonetis/validators/budgets";
import type { CalendarOutput } from "@openmonetis/validators/calendar";
import type { CommitmentsOutput } from "@openmonetis/validators/commitments";
import type { DashboardSnapshotOutput } from "@openmonetis/validators/dashboard";
import type { DebtOutput, DebtsOutput } from "@openmonetis/validators/debts";
import type { FinancialDistributionOutput } from "@openmonetis/validators/financial-distribution";
import type { PaginatedTransactionsOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

type Account = { id: string; summary: { balance: number } };
type Category = { id: string; name: string; type: string; isSystem: boolean };

test("debts keep their original amount, move accounts when paid and undo newest first", {
  skip: process.env.DEBTS_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const period = "2025-06";
    const date = "2025-06-10";

    async function setup() {
      const owner = await api.register();
      const account = await api.account(owner);
      await api.data(
        await api.request("/transactions", owner, "POST", {
          type: "income",
          paymentMethod: "pix",
          name: "Salary",
          amount: 5000,
          purchaseDate: "2025-06-01",
          personId: owner.personId,
          categoryId: owner.incomeCategoryId,
          accountId: account.id,
          isSettled: true,
          settledDate: "2025-06-01",
        }),
        201,
      );
      return { owner, account };
    }

    async function create(owner: TestIdentity, body: Record<string, unknown>) {
      return api.data<DebtOutput>(
        await api.request("/debts", owner, "POST", {
          name: "Loja Centro",
          originalAmount: 800,
          originalDueDate: "2024-03-10",
          recordedAsExpense: false,
          paymentCategoryId: owner.expenseCategoryId,
          ...body,
        }),
        201,
      );
    }

    async function balance(owner: TestIdentity, accountId: string) {
      const accounts = await api.data<Account[]>(
        await api.request(`/accounts?period=${period}`, owner),
      );
      return accounts.find((account) => account.id === accountId)?.summary.balance;
    }

    async function transactions(owner: TestIdentity) {
      const page = await api.data<PaginatedTransactionsOutput>(
        await api.request(`/transactions?period=${period}&pageSize=100`, owner),
      );
      return page.items;
    }

    await t.test("a debt is updated, paid in part and its payments count as expenses", async () => {
      const { owner, account } = await setup();
      const debt = await create(owner, { currentBalance: 1350, note: "Acordo pendente" });
      assert.deepEqual(
        [debt.status, debt.originalAmount, debt.balance, debt.accruedAmount, debt.paidAmount],
        ["open", 800, 1350, 550, 0],
      );
      assert.ok(debt.daysOverdue > 600);

      const updated = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/balance-updates`, owner, "POST", {
          balance: 1400,
          date,
        }),
        201,
      );
      assert.deepEqual([updated.balance, updated.accruedAmount], [1400, 600]);

      const paid = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/payments`, owner, "POST", {
          amount: 400,
          date,
          accountId: account.id,
          paymentMethod: "pix",
        }),
        201,
      );
      assert.deepEqual([paid.balance, paid.paidAmount, paid.originalAmount], [1000, 400, 800]);
      assert.equal(await balance(owner, account.id), 4600);
      const payment = (await transactions(owner)).find((item) => item.origin === "debtPayment");
      assert.deepEqual(
        [payment?.name, payment?.amount, payment?.categoryId, payment?.isSettled],
        ["Pagamento de dívida · Loja Centro", -400, owner.expenseCategoryId, true],
      );
      assert.equal(paid.entries.at(-1)?.transactionId, payment?.recordId);
      const month = date.slice(0, 7);
      const commitments = await api.data<CommitmentsOutput>(
        await api.request(`/reports/commitments?startPeriod=${month}&endPeriod=${month}`, owner),
      );
      assert.deepEqual(
        [commitments.months[0]?.installmentsAmount, commitments.months[0]?.billsAmount],
        [0, 400],
      );

      // The account movement changes only through the debt.
      await api.error(
        await api.request(`/transactions/${payment?.recordId}`, owner, "DELETE"),
        400,
        "GENERATED_TRANSACTION_IMMUTABLE",
      );
      await api.error(
        await api.request(`/debts/${debt.id}/payments`, owner, "POST", {
          amount: 1000.01,
          date,
          accountId: account.id,
          paymentMethod: "pix",
        }),
        400,
        "debt_payment_exceeds_balance",
      );

      const list = await api.data<DebtsOutput>(await api.request("/debts", owner));
      assert.deepEqual(list.totals, {
        balance: 1000,
        originalAmount: 800,
        accruedAmount: 600,
        paidAmount: 400,
        activeCount: 1,
      });

      // Undo removes the payment with its account movement, then the balance update.
      const undone = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/undo`, owner, "POST"),
      );
      assert.equal(undone.balance, 1400);
      assert.equal(await balance(owner, account.id), 5000);
      assert.equal(
        (await transactions(owner)).filter((item) => item.origin === "debtPayment").length,
        0,
      );
      const second = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/undo`, owner, "POST"),
      );
      assert.equal(second.balance, 1350);
    });

    await t.test("a renegotiated debt is paid by installments until settled", async () => {
      const { owner, account } = await setup();
      const debt = await create(owner, { currentBalance: 1000 });
      const agreed = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/agreement`, owner, "POST", {
          totalAmount: 900,
          installmentCount: 3,
          firstDueDate: "2025-07-10",
        }),
        201,
      );
      assert.deepEqual(
        [agreed.status, agreed.balance, agreed.agreementAdjustment, agreed.nextInstallment?.number],
        ["renegotiated", 900, -100, 1],
      );
      assert.deepEqual(
        agreed.agreement?.installments.map((item) => [item.amount, item.dueDate]),
        [
          [300, "2025-07-10"],
          [300, "2025-08-10"],
          [300, "2025-09-10"],
        ],
      );
      for (const [path, body, code] of [
        [
          "payments",
          { amount: 10, date, accountId: account.id, paymentMethod: "pix" },
          "debt_has_agreement",
        ],
        ["balance-updates", { balance: 950, date }, "debt_has_agreement"],
      ] as const)
        await api.error(
          await api.request(`/debts/${debt.id}/${path}`, owner, "POST", body),
          400,
          code,
        );

      const payment = { date, accountId: account.id, paymentMethod: "boleto" };
      await api.data(
        await api.request(
          `/debts/${debt.id}/agreement/installments/1/payment`,
          owner,
          "POST",
          payment,
        ),
        201,
      );
      await api.error(
        await api.request(
          `/debts/${debt.id}/agreement/installments/1/payment`,
          owner,
          "POST",
          payment,
        ),
        400,
        "debt_installment_already_paid",
      );
      const installment = (await transactions(owner)).find((item) =>
        item.name.startsWith("Parcela 1/3"),
      );
      assert.equal(installment?.amount, -300);

      // An agreement is undone only after its installments.
      const afterUndo = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/undo`, owner, "POST"),
      );
      assert.deepEqual([afterUndo.status, afterUndo.balance], ["renegotiated", 900]);
      const reopened = await api.data<DebtOutput>(
        await api.request(`/debts/${debt.id}/undo`, owner, "POST"),
      );
      assert.deepEqual(
        [reopened.status, reopened.balance, reopened.agreement],
        ["open", 1000, null],
      );

      await api.data(
        await api.request(`/debts/${debt.id}/agreement`, owner, "POST", {
          totalAmount: 1000,
          installmentCount: 2,
          firstDueDate: "2025-07-10",
        }),
        201,
      );
      for (const number of [1, 2])
        await api.data(
          await api.request(
            `/debts/${debt.id}/agreement/installments/${number}/payment`,
            owner,
            "POST",
            payment,
          ),
          201,
        );
      const settled = await api.data<DebtOutput>(await api.request(`/debts/${debt.id}`, owner));
      assert.deepEqual([settled.status, settled.balance, settled.paidAmount], ["paid", 0, 1000]);
      // Totals describe the debts still open, so a settled debt leaves them.
      const list = await api.data<DebtsOutput>(await api.request("/debts", owner));
      assert.deepEqual(list.totals, {
        balance: 0,
        originalAmount: 0,
        accruedAmount: 0,
        paidAmount: 0,
        activeCount: 0,
      });
      assert.equal(await balance(owner, account.id), 4000);
    });

    await t.test("payments of a debt already recorded go to the payments category", async () => {
      const { owner, account } = await setup();
      const categories = await api.data<Category[]>(await api.request("/categories", owner));
      const payments = categories.find(
        (category) => category.name === invoicePaymentCategoryName && category.isSystem,
      );
      const debt = await create(owner, { recordedAsExpense: true, paymentCategoryId: null });
      await api.data(
        await api.request(`/debts/${debt.id}/payments`, owner, "POST", {
          amount: 100,
          date,
          accountId: account.id,
          paymentMethod: "pix",
        }),
        201,
      );
      const payment = (await transactions(owner)).find(
        (item) => item.origin === "recordedDebtPayment",
      );
      assert.equal(payment?.categoryId, payments?.id);
      assert.equal(await balance(owner, account.id), 4900, "the account still pays it");

      // A debt not recorded needs a category for its payments.
      const uncategorized = await create(owner, { paymentCategoryId: null });
      await api.error(
        await api.request(`/debts/${uncategorized.id}/payments`, owner, "POST", {
          amount: 10,
          date,
          accountId: account.id,
          paymentMethod: "pix",
        }),
        400,
        "debt_payment_category_required",
      );

      // Deleting a debt removes its payments from the account.
      await api.data(await api.request(`/debts/${debt.id}`, owner, "DELETE"));
      assert.equal(await balance(owner, account.id), 5000);
    });

    await t.test("debts, accounts and categories of another user are never reached", async () => {
      const { owner, account } = await setup();
      const stranger = await setup();
      const debt = await create(owner, {});
      await api.error(await api.request(`/debts/${debt.id}`, stranger.owner), 404);
      await api.error(
        await api.request(`/debts/${debt.id}/payments`, stranger.owner, "POST", {
          amount: 10,
          date,
          accountId: stranger.account.id,
          paymentMethod: "pix",
        }),
        404,
      );
      await api.error(
        await api.request(`/debts/${debt.id}/payments`, owner, "POST", {
          amount: 10,
          date,
          accountId: stranger.account.id,
          paymentMethod: "pix",
        }),
        404,
        "account_not_found",
      );
      await api.error(
        await api.request(`/debts/${debt.id}/payments`, owner, "POST", {
          amount: 10,
          date,
          accountId: account.id,
          paymentMethod: "pix",
          categoryId: stranger.owner.expenseCategoryId,
        }),
        400,
        "debt_category_invalid",
      );
      await api.error(await api.request(`/debts/${debt.id}`, stranger.owner, "DELETE"), 404);
      const list = await api.data<DebtsOutput>(await api.request("/debts", stranger.owner));
      assert.deepEqual(list.items, []);
    });

    await t.test(
      "agreements support down payments, installment editing, and full cash-flow continuity without double counting",
      async () => {
        const owner = await api.register();
        const stranger = await api.register();
        const account = await api.account(owner);
        await api.data(
          await api.request("/transactions", owner, "POST", {
            type: "income",
            paymentMethod: "pix",
            name: "Saldo inicial",
            amount: 10_000,
            purchaseDate: "2025-06-01",
            personId: owner.personId,
            categoryId: owner.incomeCategoryId,
            accountId: account.id,
            isSettled: true,
            settledDate: "2025-06-01",
          }),
          201,
        );

        const parentCategory = await api.data<{ id: string }>(
          await api.request("/categories", owner, "POST", {
            name: "Acordos Saúde",
            type: "expense",
            icon: "heart-pulse",
          }),
          201,
        );
        const childCategory = await api.data<{ id: string }>(
          await api.request("/categories", owner, "POST", {
            name: "Bem-estar Acordo",
            type: "expense",
            icon: "heart",
            parentId: parentCategory.id,
          }),
          201,
        );

        await api.data(
          await api.request("/budgets", owner, "POST", {
            categoryId: parentCategory.id,
            period: "2025-06",
            amount: 2000,
          }),
          201,
        );

        // Debt A: not recorded as expense yet, assigned to subcategory, renegotiated with Entrada + 2x.
        const unrecordedDebt = await create(owner, {
          name: "Banco Alfa",
          originalAmount: 5000,
          currentBalance: 5500,
          recordedAsExpense: false,
          paymentCategoryId: childCategory.id,
        });
        const agreedA = await api.data<DebtOutput>(
          await api.request(`/debts/${unrecordedDebt.id}/agreement`, owner, "POST", {
            totalAmount: 5267.33,
            installmentCount: 2,
            firstDueDate: "2025-07-10",
            downPaymentAmount: 1787.83,
            downPaymentDueDate: "2025-06-05",
          }),
          201,
        );
        assert.deepEqual(
          agreedA.agreement?.installments.map((item) => [
            item.number,
            item.isDownPayment,
            item.amount,
            item.dueDate,
          ]),
          [
            [0, true, 1787.83, "2025-06-05"],
            [1, false, 1739.75, "2025-07-10"],
            [2, false, 1739.75, "2025-08-10"],
          ],
        );

        // Debt B: already recorded as expense (e.g. old credit card invoice) -> impacts cash, not expenses/budgets.
        const recordedDebt = await create(owner, {
          name: "Cartão Antigo",
          originalAmount: 1000,
          currentBalance: 1000,
          recordedAsExpense: true,
          paymentCategoryId: null,
        });
        await api.data<DebtOutput>(
          await api.request(`/debts/${recordedDebt.id}/agreement`, owner, "POST", {
            totalAmount: 1000,
            installmentCount: 2,
            firstDueDate: "2025-06-15",
          }),
          201,
        );

        // Transactions list projects pending down payment & future installments, excluded from account statement until paid.
        const juneTransactionsBefore = await api.data<PaginatedTransactionsOutput>(
          await api.request("/transactions?period=2025-06&pageSize=100", owner),
        );
        const projectedDownPayment = juneTransactionsBefore.items.find(
          (item) => item.name === "Entrada · Banco Alfa",
        );
        assert.deepEqual(
          [
            projectedDownPayment?.amount,
            projectedDownPayment?.isSettled,
            projectedDownPayment?.recordId,
            projectedDownPayment?.origin,
            projectedDownPayment?.currentInstallment,
            projectedDownPayment?.installmentCount,
          ],
          [-1787.83, false, null, "debtPayment", null, null],
        );
        const julyTransactionsBefore = await api.data<PaginatedTransactionsOutput>(
          await api.request("/transactions?period=2025-07&pageSize=100", owner),
        );
        const projectedJulyInstallment = julyTransactionsBefore.items.find(
          (item) => item.name === "Parcela 1/2 · Banco Alfa",
        );
        assert.deepEqual(
          [
            projectedJulyInstallment?.amount,
            projectedJulyInstallment?.isSettled,
            projectedJulyInstallment?.currentInstallment,
            projectedJulyInstallment?.installmentCount,
          ],
          [-1739.75, false, 1, 2],
        );
        const payablesTransactions = await api.data<PaginatedTransactionsOutput>(
          await api.request("/transactions?period=2025-06&payables=true&pageSize=100", owner),
        );
        assert.equal(
          payablesTransactions.items.some((item) => item.name === "Entrada · Banco Alfa"),
          true,
        );
        const parentFilteredTransactions = await api.data<PaginatedTransactionsOutput>(
          await api.request(
            `/transactions?period=2025-06&categoryIds=${parentCategory.id}&pageSize=100`,
            owner,
          ),
        );
        assert.equal(
          parentFilteredTransactions.items.some((item) => item.name === "Entrada · Banco Alfa"),
          true,
        );
        const statementBefore = await api.data<PaginatedTransactionsOutput>(
          await api.request(
            `/transactions?period=2025-06&view=accountStatement&accountIds=${account.id}&pageSize=100`,
            owner,
          ),
        );
        assert.equal(
          statementBefore.items.some((item) => item.name === "Entrada · Banco Alfa"),
          false,
        );

        // Dashboard before payment: both reduce projected cash, only unrecorded counts as expense.
        const snapshotBefore = await api.data<DashboardSnapshotOutput>(
          await api.request("/dashboard/snapshot?period=2025-06", owner),
        );
        assert.equal(snapshotBefore.metrics.projected.current, 7712.17);
        assert.equal(snapshotBefore.metrics.expenses.current, 1787.83);
        assert.deepEqual(snapshotBefore.paymentStatus.expenses, {
          confirmed: 0,
          pending: 1787.83,
          total: 1787.83,
        });
        assert.equal(snapshotBefore.categoryBreakdown.expenses[0]?.categoryId, parentCategory.id);
        assert.equal(snapshotBefore.categoryBreakdown.expenses[0]?.amount, 1787.83);

        // Bills and Calendar show both the down payment and installment due in 2025-06.
        const billsBefore = await api.data<DashboardBillsOutput>(
          await api.request("/bills?period=2025-06", owner),
        );
        assert.equal(billsBefore.totalOpen, 2287.83);
        const debtABill = billsBefore.items.find(
          (item) => item.debtId === unrecordedDebt.id && item.debtInstallmentNumber === 0,
        );
        assert.ok(debtABill);
        assert.equal(debtABill.name, "Entrada · Acordo · Banco Alfa");
        assert.equal(debtABill.amount, 1787.83);
        assert.equal(debtABill.currentInstallment, null);

        const calendar = await api.data<CalendarOutput>(
          await api.request("/calendar?period=2025-06", owner),
        );
        const june5 = calendar.days.find((day) => day.date === "2025-06-05");
        assert.equal(
          june5?.entries.some((entry) => entry.kind === "bill" && entry.billId === debtABill.id),
          true,
        );

        // Commitments include both agreements across months and list them in endingSeries.
        const commitments = await api.data<CommitmentsOutput>(
          await api.request("/reports/commitments?startPeriod=2025-06&endPeriod=2025-09", owner),
        );
        assert.deepEqual(
          commitments.months.map((month) => [month.period, month.installmentsAmount]),
          [
            ["2025-06", 2287.83],
            ["2025-07", 2239.75],
            ["2025-08", 1739.75],
            ["2025-09", 0],
          ],
        );
        assert.equal(
          commitments.endingSeries.some((series) => series.seriesId === unrecordedDebt.id),
          true,
        );

        // Budgets project Debt A (rolling up from subcategory to parent) and exclude Debt B.
        const budgetBefore = await api.data<BudgetOverviewOutput>(
          await api.request("/budgets?period=2025-06", owner),
        );
        assert.equal(budgetBefore.actualSpentAmount, 0);
        assert.equal(budgetBefore.projectedAmount, 1787.83);
        assert.equal(budgetBefore.committedAmount, 1787.83);

        // Financial distribution includes Debt A only in forecast mode, never Debt B.
        const distActualBefore = await api.data<FinancialDistributionOutput>(
          await api.request(
            "/reports/financial-distribution?period=2025-06&mode=actual&personScope=admin",
            owner,
          ),
        );
        assert.equal(distActualBefore.expenseAmount, 0);
        const distForecastBefore = await api.data<FinancialDistributionOutput>(
          await api.request(
            "/reports/financial-distribution?period=2025-06&mode=forecast&personScope=admin",
            owner,
          ),
        );
        assert.equal(distForecastBefore.expenseAmount, 1787.83);

        // Paying Debt A down payment (#0) through Bills rejects wrong amount and succeeds with exact amount.
        await api.error(
          await api.request("/bills/2025-06/payments", owner, "POST", {
            billId: debtABill.id,
            accountId: account.id,
            paidAt: "2025-06-05",
            amount: 1000,
            paymentMethod: "pix",
          }),
          400,
          "debt_invalid_amount",
        );
        await api.data(
          await api.request("/bills/2025-06/payments", owner, "POST", {
            billId: debtABill.id,
            accountId: account.id,
            paidAt: "2025-06-05",
            amount: 1787.83,
            paymentMethod: "pix",
          }),
          201,
        );

        // Continuity after paying Entrada (#0): no jumps or double counting anywhere, including /transactions!
        assert.equal(await balance(owner, account.id), 8212.17);
        const juneTransactionsAfter = await api.data<PaginatedTransactionsOutput>(
          await api.request("/transactions?period=2025-06&pageSize=100", owner),
        );
        const downPaymentRowsAfter = juneTransactionsAfter.items.filter(
          (item) => item.name === "Entrada · Banco Alfa",
        );
        assert.equal(downPaymentRowsAfter.length, 1);
        assert.equal(downPaymentRowsAfter[0]?.isSettled, true);
        assert.ok(downPaymentRowsAfter[0]?.recordId);
        const statementAfter = await api.data<PaginatedTransactionsOutput>(
          await api.request(
            `/transactions?period=2025-06&view=accountStatement&accountIds=${account.id}&pageSize=100`,
            owner,
          ),
        );
        assert.equal(
          statementAfter.items.some((item) => item.name === "Entrada · Banco Alfa"),
          true,
        );

        const snapshotAfter = await api.data<DashboardSnapshotOutput>(
          await api.request("/dashboard/snapshot?period=2025-06", owner),
        );
        assert.equal(snapshotAfter.metrics.projected.current, 7712.17);
        assert.equal(snapshotAfter.metrics.expenses.current, 1787.83);
        assert.deepEqual(snapshotAfter.paymentStatus.expenses, {
          confirmed: 1787.83,
          pending: 0,
          total: 1787.83,
        });
        const commitmentsAfter = await api.data<CommitmentsOutput>(
          await api.request("/reports/commitments?startPeriod=2025-06&endPeriod=2025-06", owner),
        );
        assert.deepEqual(
          [commitmentsAfter.months[0]?.installmentsAmount, commitmentsAfter.months[0]?.billsAmount],
          [2287.83, 0],
          "a paid installment is not counted again as a bill",
        );
        const budgetAfter = await api.data<BudgetOverviewOutput>(
          await api.request("/budgets?period=2025-06", owner),
        );
        assert.equal(budgetAfter.actualSpentAmount, 1787.83);
        assert.equal(budgetAfter.projectedAmount, 0);
        assert.equal(budgetAfter.committedAmount, 1787.83);
        const distActualAfter = await api.data<FinancialDistributionOutput>(
          await api.request(
            "/reports/financial-distribution?period=2025-06&mode=actual&personScope=admin",
            owner,
          ),
        );
        assert.equal(distActualAfter.expenseAmount, 1787.83);
        const distForecastAfter = await api.data<FinancialDistributionOutput>(
          await api.request(
            "/reports/financial-distribution?period=2025-06&mode=forecast&personScope=admin",
            owner,
          ),
        );
        assert.equal(distForecastAfter.expenseAmount, 1787.83);

        // Edit remaining pending installments #1 and #2 while Entrada (#0) is paid.
        await api.error(
          await api.request(
            `/debts/${unrecordedDebt.id}/agreement/installments`,
            stranger,
            "PATCH",
            { installments: [{ number: 1, amount: 1739.75, dueDate: "2025-07-20" }] },
          ),
          404,
        );
        await api.error(
          await api.request(`/debts/${unrecordedDebt.id}/agreement/installments`, owner, "PATCH", {
            installments: [{ number: 0, amount: 1787.83, dueDate: "2025-06-06" }],
          }),
          400,
          "debt_installment_already_paid",
        );
        await api.error(
          await api.request(`/debts/${unrecordedDebt.id}/agreement/installments`, owner, "PATCH", {
            installments: [{ number: 1, amount: 2000, dueDate: "2025-07-20" }],
          }),
          400,
          "debt_agreement_total_mismatch",
        );
        const edited = await api.data<DebtOutput>(
          await api.request(`/debts/${unrecordedDebt.id}/agreement/installments`, owner, "PATCH", {
            installments: [
              { number: 1, amount: 2000, dueDate: "2025-07-20" },
              { number: 2, amount: 1479.5, dueDate: "2025-08-25" },
            ],
          }),
        );
        assert.equal(edited.balance, 3479.5);
        assert.deepEqual(
          edited.agreement?.installments.map((item) => [
            item.number,
            item.isDownPayment,
            item.amount,
            item.dueDate,
            item.isPaid,
          ]),
          [
            [0, true, 1787.83, "2025-06-05", true],
            [1, false, 2000, "2025-07-20", false],
            [2, false, 1479.5, "2025-08-25", false],
          ],
        );

        // July bills and transactions immediately reflect the edited amount and due date.
        const julyBills = await api.data<DashboardBillsOutput>(
          await api.request("/bills?period=2025-07", owner),
        );
        const editedBill = julyBills.items.find(
          (item) => item.debtId === unrecordedDebt.id && item.debtInstallmentNumber === 1,
        );
        assert.deepEqual([editedBill?.amount, editedBill?.dueDate], [2000, "2025-07-20"]);
        const julyTransactionsAfter = await api.data<PaginatedTransactionsOutput>(
          await api.request("/transactions?period=2025-07&pageSize=100", owner),
        );
        const editedTransaction = julyTransactionsAfter.items.find(
          (item) => item.name === "Parcela 1/2 · Banco Alfa",
        );
        assert.deepEqual(
          [editedTransaction?.amount, editedTransaction?.dueDate],
          [-2000, "2025-07-20"],
        );
      },
    );
  });
});
