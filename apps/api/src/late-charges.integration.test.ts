import assert from "node:assert/strict";
import test from "node:test";
import { invoicePaymentCategoryName, lateChargeCategoryName } from "@openmonetis/domain/categories";
import type { DashboardBillsOutput } from "@openmonetis/validators/bills";
import type { CommitmentsOutput } from "@openmonetis/validators/commitments";
import type {
  PaginatedTransactionsOutput,
  TransactionImportMatchesOutput,
  TransactionOutput,
} from "@openmonetis/validators/transactions";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

type Account = { id: string; summary: { balance: number } };
type Category = { id: string; name: string; type: string };

test("late charges are paid with a bill as their own expense and leave with it", {
  skip: process.env.LATE_CHARGES_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const { db, transactions } = await import("@openmonetis/db");
    const { eq } = await import("drizzle-orm");
    const period = "2020-01";

    async function setup() {
      const owner = await api.register();
      const account = await api.account(owner);
      const categories = await api.data<Category[]>(await api.request("/categories", owner));
      const lateChargeCategory = categories.find(
        (category) => category.name === lateChargeCategoryName && category.type === "expense",
      );
      assert.ok(lateChargeCategory, "new users get the late charge category");
      await api.data(
        await api.request("/transactions", owner, "POST", {
          type: "income",
          paymentMethod: "pix",
          name: "Salary",
          amount: 1000,
          purchaseDate: "2020-01-01",
          personId: owner.personId,
          categoryId: owner.incomeCategoryId,
          accountId: account.id,
          isSettled: true,
          settledDate: "2020-01-01",
        }),
        201,
      );
      return { owner, account, categories, lateChargeCategoryId: lateChargeCategory.id };
    }

    async function bill(
      owner: TestIdentity,
      accountId: string,
      overrides: Record<string, unknown> = {},
    ) {
      return api.data<TransactionOutput>(
        await api.request("/transactions", owner, "POST", {
          type: "expense",
          paymentMethod: "boleto",
          name: "Conta de luz",
          amount: 200,
          purchaseDate: "2020-01-05",
          dueDate: "2020-01-10",
          personId: owner.personId,
          categoryId: owner.expenseCategoryId,
          accountId,
          isSettled: false,
          ...overrides,
        }),
        201,
      );
    }

    async function list(owner: TestIdentity, of = period) {
      const page = await api.data<PaginatedTransactionsOutput>(
        await api.request(`/transactions?period=${of}&pageSize=100`, owner),
      );
      return page.items;
    }

    async function balance(owner: TestIdentity, accountId: string) {
      const accounts = await api.data<Account[]>(
        await api.request(`/accounts?period=${period}`, owner),
      );
      return accounts.find((account) => account.id === accountId)?.summary.balance;
    }

    await t.test(
      "a bill paid late keeps its amount and the charges become a linked expense",
      async () => {
        const { owner, account, lateChargeCategoryId } = await setup();
        const created = await bill(owner, account.id);
        await api.data(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [created.recordId],
            isSettled: true,
            settledDate: "2020-01-22",
            lateCharge: { amount: 15, categoryId: lateChargeCategoryId },
          }),
        );
        const items = await list(owner);
        const original = items.find((item) => item.recordId === created.recordId);
        const charge = items.find((item) => item.origin === "lateCharge");
        assert.ok(original && charge);
        assert.deepEqual(
          [original.settledAmount, original.lateChargeAmount, original.categoryId],
          [200, 15, owner.expenseCategoryId],
        );
        assert.deepEqual(
          {
            name: charge.name,
            amount: charge.amount,
            categoryId: charge.categoryId,
            accountId: charge.accountId,
            purchaseDate: charge.purchaseDate,
            isSettled: charge.isSettled,
            personId: charge.personId,
            lateChargeSource: charge.lateChargeSource,
          },
          {
            name: "Juros e multa · Conta de luz",
            amount: -15,
            categoryId: lateChargeCategoryId,
            accountId: account.id,
            purchaseDate: "2020-01-22",
            isSettled: true,
            personId: owner.personId,
            lateChargeSource: {
              transactionId: created.recordId,
              recurringRuleId: null,
              purchaseDate: null,
            },
          },
        );
        assert.equal(
          await balance(owner, account.id),
          785,
          "the account pays the bill and charges",
        );

        const commitments = await api.data<CommitmentsOutput>(
          await api.request("/reports/commitments?startPeriod=2020-01&endPeriod=2020-01", owner),
        );
        assert.equal(commitments.months[0]?.billsAmount, 215);

        // Charges change only through the bill's settlement.
        assert.ok(charge.recordId);
        await api.error(
          await api.request(`/transactions/${charge.recordId}`, owner, "PATCH", { amount: 1 }),
          400,
          "GENERATED_TRANSACTION_IMMUTABLE",
        );
        await api.error(
          await api.request(`/transactions/${charge.recordId}`, owner, "DELETE"),
          400,
          "GENERATED_TRANSACTION_IMMUTABLE",
        );

        // A statement row with the total the bank debited is recognised as the bill.
        const matches = await api.data<TransactionImportMatchesOutput>(
          await api.request("/transactions/imports/matches", owner, "POST", {
            destinationType: "account",
            destinationId: account.id,
            rows: [
              {
                rowKey: "light",
                externalId: "light-late",
                name: "PAGAMENTO CONTA DE LUZ",
                amount: 215,
                type: "expense",
                purchaseDate: "2020-01-22",
              },
            ],
          }),
        );
        assert.equal(matches.rows[0]?.suggestedTransactionId, created.recordId);

        // Undoing the payment removes the charges with it.
        await api.data(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [created.recordId],
            isSettled: false,
          }),
        );
        assert.equal((await list(owner)).filter((item) => item.origin === "lateCharge").length, 0);
        assert.equal(await balance(owner, account.id), 1000);
      },
    );

    await t.test("deleting a bill paid with charges removes the charges too", async () => {
      const { owner, account, lateChargeCategoryId } = await setup();
      const created = await bill(owner, account.id);
      await api.data(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [created.recordId],
          isSettled: true,
          settledDate: "2020-01-22",
          lateCharge: { amount: 15, categoryId: lateChargeCategoryId },
        }),
      );
      assert.ok(created.recordId);
      await api.data(await api.request(`/transactions/${created.recordId}`, owner, "DELETE"));
      const left = await db
        .select()
        .from(transactions)
        .where(eq(transactions.lateChargeSourceTransactionId, created.recordId));
      assert.deepEqual(left, []);
      assert.equal(await balance(owner, account.id), 1000);
    });

    await t.test("charges are refused where they cannot apply", async () => {
      const { owner, account, categories, lateChargeCategoryId } = await setup();
      const stranger = await setup();
      const first = await bill(owner, account.id);
      const second = await bill(owner, account.id, { name: "Internet" });
      const lateCharge = { amount: 15, categoryId: lateChargeCategoryId };
      await api.error(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [first.recordId, second.recordId],
          isSettled: true,
          lateCharge,
        }),
        400,
        "LATE_CHARGE_REQUIRES_SINGLE",
      );
      const income = await api.data<TransactionOutput>(
        await api.request("/transactions", owner, "POST", {
          type: "income",
          paymentMethod: "pix",
          name: "Client",
          amount: 50,
          purchaseDate: "2020-01-05",
          personId: owner.personId,
          categoryId: owner.incomeCategoryId,
          accountId: account.id,
          isSettled: false,
        }),
        201,
      );
      await api.error(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [income.recordId],
          isSettled: true,
          lateCharge,
        }),
        400,
        "LATE_CHARGE_UNSUPPORTED",
      );
      const systemCategory = categories.find(
        (category) => category.name === invoicePaymentCategoryName,
      );
      assert.ok(systemCategory);
      for (const categoryId of [
        owner.incomeCategoryId,
        systemCategory.id,
        stranger.lateChargeCategoryId,
      ])
        await api.error(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [first.recordId],
            isSettled: true,
            lateCharge: { amount: 15, categoryId },
          }),
          400,
          "LATE_CHARGE_CATEGORY_INVALID",
        );
      await api.error(
        await api.request("/transactions/settlement", owner, "PATCH", {
          ids: [first.recordId],
          isSettled: true,
          lateCharge: { amount: 0, categoryId: lateChargeCategoryId },
        }),
        400,
      );
      // A refused payment changes nothing.
      assert.equal(await balance(owner, account.id), 1000);
      const items = await list(owner);
      assert.equal(items.find((item) => item.recordId === first.recordId)?.isSettled, false);
    });

    await t.test(
      "a recurring occurrence keeps its charges and the next one is untouched",
      async () => {
        const { owner, account, lateChargeCategoryId } = await setup();
        const rent = await bill(owner, account.id, {
          name: "Aluguel",
          amount: 500,
          dueDate: undefined,
          condition: "recurring",
          recurrenceFrequency: "monthly",
        });
        assert.ok(rent.recurringRuleId);
        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            recurringRuleId: rent.recurringRuleId,
            purchaseDate: "2020-01-05",
            isSettled: true,
            settledDate: "2020-01-20",
            lateCharge: { amount: 20, categoryId: lateChargeCategoryId },
          }),
        );
        const january = await list(owner);
        const occurrence = january.find((item) => item.recurringRuleId === rent.recurringRuleId);
        const charge = january.find((item) => item.origin === "lateCharge");
        assert.equal(occurrence?.lateChargeAmount, 20);
        assert.deepEqual(charge?.lateChargeSource, {
          transactionId: null,
          recurringRuleId: rent.recurringRuleId,
          purchaseDate: "2020-01-05",
        });
        const february = await list(owner, "2020-02");
        const next = february.find((item) => item.recurringRuleId === rent.recurringRuleId);
        assert.deepEqual([next?.isSettled, next?.lateChargeAmount, next?.amount], [false, 0, -500]);
        assert.equal(await balance(owner, account.id), 480);

        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            recurringRuleId: rent.recurringRuleId,
            purchaseDate: "2020-01-05",
            isSettled: false,
          }),
        );
        assert.equal((await list(owner)).filter((item) => item.origin === "lateCharge").length, 0);
        assert.equal(await balance(owner, account.id), 1000);
      },
    );

    await t.test("bills paid from the dashboard accept the same charges", async () => {
      const { owner, account, lateChargeCategoryId } = await setup();
      const created = await bill(owner, account.id);
      const bills = await api.data<DashboardBillsOutput>(
        await api.request(`/bills?period=${period}`, owner),
      );
      const target = bills.items.find((item) => item.recordId === created.recordId);
      assert.ok(target);
      await api.data(
        await api.request(`/bills/${period}/payments`, owner, "POST", {
          billId: target.id,
          accountId: account.id,
          paidAt: "2020-01-15",
          lateCharge: { amount: 7.35, categoryId: lateChargeCategoryId },
        }),
        201,
      );
      const charge = (await list(owner)).find((item) => item.origin === "lateCharge");
      assert.deepEqual([charge?.amount, charge?.purchaseDate], [-7.35, "2020-01-15"]);
      assert.equal(await balance(owner, account.id), 792.65);
    });
  });
});
