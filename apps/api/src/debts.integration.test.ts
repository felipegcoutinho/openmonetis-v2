import assert from "node:assert/strict";
import test from "node:test";
import { invoicePaymentCategoryName } from "@openmonetis/domain/categories";
import type { DebtOutput, DebtsOutput } from "@openmonetis/validators/debts";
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
  });
});
