import assert from "node:assert/strict";
import test from "node:test";
import type { DashboardSnapshotOutput } from "@openmonetis/validators/dashboard";
import type { InstallmentsReportOutput } from "@openmonetis/validators/installments";
import type { DashboardInvoicesOutput } from "@openmonetis/validators/invoices";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

test("financial mutations preserve cents, occurrence history and ownership", {
  skip: process.env.FINANCIAL_INTEGRITY_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const owner = await api.register();
    const stranger = await api.register();
    const foreignAccount = await api.account(stranger);
    const {
      db,
      transactions,
      transactionSplits,
      recurringTransactionRules,
      recurringTransactionOccurrences,
      recurringTransactionSplits,
      settlementEvents,
    } = await import("@openmonetis/db");
    const { and, eq } = await import("drizzle-orm");
    async function snapshot() {
      const tables = await Promise.all([
        db.select().from(transactions),
        db.select().from(transactionSplits),
        db.select().from(recurringTransactionRules),
        db.select().from(recurringTransactionOccurrences),
        db.select().from(recurringTransactionSplits),
        db.select().from(settlementEvents),
      ]);
      return tables.map((rows) => rows.map((row) => JSON.stringify(row)).sort());
    }
    async function listing(period: string) {
      return api.data<{ items: TransactionOutput[] }>(
        await api.request(`/transactions?period=${period}&pageSize=100`, owner),
      );
    }
    async function get(id: string) {
      return api.data<TransactionOutput>(await api.request(`/transactions/${id}`, owner));
    }

    await t.test(
      "a mixed-owner bulk settlement rejects the entire batch without events or partial writes",
      async () => {
        const own = await api.expense(owner, { isSettled: false });
        const foreign = await api.expense(stranger, { isSettled: false });
        const before = await snapshot();
        await api.error(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [own.id, foreign.id],
            isSettled: true,
            settledDate: "2020-01-20",
          }),
          404,
        );
        assert.deepEqual(await snapshot(), before);
      },
    );

    await t.test(
      "foreign settlement accounts and split participants cannot alter an existing expense",
      async () => {
        const own = await api.expense(owner, { isSettled: false });
        const before = await snapshot();
        await api.error(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [own.id],
            isSettled: true,
            settledDate: "2020-01-20",
            accountId: foreignAccount.id,
          }),
          404,
        );
        await api.error(
          await api.request(`/transactions/${own.id}`, owner, "PATCH", {
            splitShares: [
              { personId: owner.personId, amount: 5 },
              { personId: stranger.personId, amount: 5.01 },
            ],
          }),
          404,
        );
        assert.deepEqual(await snapshot(), before);
      },
    );

    await t.test(
      "foreign filters and exports do not reveal another user's transactions",
      async () => {
        const foreign = await api.expense(stranger, {
          accountId: foreignAccount.id,
          name: "Private foreign purchase",
        });
        for (const filter of [
          `personIds=${stranger.personId}`,
          `accountIds=${foreignAccount.id}`,
          `categoryIds=${stranger.expenseCategoryId}`,
        ]) {
          const result = await api.data<{ items: TransactionOutput[] }>(
            await api.request(`/transactions?period=2020-01&${filter}`, owner),
          );
          assert.deepEqual(result.items, []);
          const exported = await api.data<{ rowCount: number; contentBase64: string }>(
            await api.request(`/transactions/export?period=2020-01&format=csv&${filter}`, owner),
          );
          assert.equal(exported.rowCount, 0);
          assert.equal(
            Buffer.from(exported.contentBase64, "base64").toString().includes(foreign.name),
            false,
          );
        }
      },
    );

    await t.test(
      "actual settlement conserves split cents and undo restores the original projection",
      async () => {
        const guest = await api.data<{ id: string }>(
          await api.request("/people", owner, "POST", { name: "Guest" }),
          201,
        );
        const own = await api.expense(owner, {
          amount: 100.01,
          isSettled: false,
          splitShares: [
            { personId: owner.personId, amount: 60.01 },
            { personId: guest.id, amount: 40 },
          ],
        });
        await api.data(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [own.id],
            isSettled: true,
            settledDate: "2020-02-03",
            settledAmount: 90.01,
          }),
        );
        const paid = await get(own.id);
        assert.equal(paid.plannedAmount, 100.01);
        assert.equal(paid.displayAmount, 90.01);
        assert.equal(paid.settledDate, "2020-02-03");
        const allocations = await db.select().from(transactionSplits);
        const shares = allocations.filter((row) => row.transactionId === own.id);
        assert.equal(
          shares.reduce(
            (total, row) => total + Math.round(Math.abs(Number(row.settledAmount)) * 100),
            0,
          ),
          9001,
        );
        const statement = await api.data<{ items: TransactionOutput[] }>(
          await api.request(
            `/transactions?period=2020-02&view=accountStatement&accountIds=${own.accountId}`,
            owner,
          ),
        );
        assert.equal(
          statement.items
            .filter((item) => item.recordId === own.id)
            .reduce(
              (sum, item) =>
                sum + Math.round(Math.abs(item.allocation?.amount ?? item.amount) * 100),
              0,
            ),
          9001,
        );
        await api.data(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [own.id],
            isSettled: false,
          }),
        );
        const undone = await get(own.id);
        assert.equal(undone.displayAmount, 100.01);
        assert.equal(undone.isSettled, false);
        const after = await api.data<{ items: TransactionOutput[] }>(
          await api.request(
            `/transactions?period=2020-02&view=accountStatement&accountIds=${own.accountId}`,
            owner,
          ),
        );
        assert.equal(
          after.items.some((item) => item.recordId === own.id),
          false,
        );
      },
    );

    await t.test(
      "installments conserve the total and deleting a single installment preserves its siblings",
      async () => {
        const own = await api.expense(owner, {
          amount: 100.01,
          condition: "installment",
          installmentCount: 3,
          isSettled: false,
        });
        const items = (await Promise.all(["2020-01", "2020-02", "2020-03"].map(listing)))
          .flatMap((result) => result.items)
          .filter((item) => item.seriesId === own.seriesId);
        assert.equal(items.length, 3);
        assert.equal(
          items.reduce((total, item) => total + Math.round(item.displayAmount * 100), 0),
          10001,
        );
        const middle = items.find((item) => item.currentInstallment === 2);
        assert.ok(middle);
        await api.data(
          await api.request(`/transactions/${middle.id}?scope=single`, owner, "DELETE"),
        );
        const remaining = (await Promise.all(["2020-01", "2020-02", "2020-03"].map(listing)))
          .flatMap((result) => result.items)
          .filter((item) => item.seriesId === own.seriesId);
        assert.deepEqual(
          remaining.map((item) => item.currentInstallment),
          [1, 3],
        );
        assert.equal(
          remaining.reduce((total, item) => total + Math.round(item.displayAmount * 100), 0),
          10001 - Math.round(middle.displayAmount * 100),
        );
      },
    );

    await t.test(
      "recurring settlement rejects foreign rules, foreign accounts and dates outside the series",
      async () => {
        const own = await api.expense(owner, {
          condition: "recurring",
          recurrenceFrequency: "monthly",
          recurrenceEndDate: "2020-03-10",
          isSettled: false,
        });
        assert.ok(own.recurringRuleId);
        const before = await snapshot();
        const body = {
          recurringRuleId: own.recurringRuleId,
          purchaseDate: "2020-01-10",
          isSettled: true,
          settledDate: "2020-01-20",
        };
        await api.error(
          await api.request(
            "/transactions/recurring-occurrences/settlement",
            stranger,
            "PATCH",
            body,
          ),
          404,
        );
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...body,
            accountId: foreignAccount.id,
          }),
          404,
        );
        for (const purchaseDate of ["2019-12-10", "2020-01-11", "2020-04-10"]) {
          await api.error(
            await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
              ...body,
              purchaseDate,
            }),
            400,
            "INVALID_RECURRING_OCCURRENCE",
          );
        }
        assert.deepEqual(await snapshot(), before);
      },
    );

    await t.test(
      "recurring settlement and undo affect only the selected occurrence through the inclusive deadline",
      async () => {
        const own = await api.expense(owner, {
          amount: 25.01,
          condition: "recurring",
          recurrenceFrequency: "monthly",
          recurrenceEndDate: "2020-03-10",
          isSettled: false,
        });
        const body = {
          recurringRuleId: own.recurringRuleId,
          purchaseDate: "2020-02-10",
          isSettled: true,
          settledDate: "2020-02-11",
          settledAmount: 24.99,
        };
        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", body),
        );
        const occurrences = (
          await Promise.all(["2020-01", "2020-02", "2020-03", "2020-04"].map(listing))
        )
          .flatMap((result) => result.items)
          .filter((item) => item.recurringRuleId === own.recurringRuleId);
        assert.deepEqual(
          occurrences.map((item) => [item.purchaseDate, item.displayAmount, item.isSettled]),
          [
            ["2020-01-10", 25.01, false],
            ["2020-02-10", 24.99, true],
            ["2020-03-10", 25.01, false],
          ],
        );
        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...body,
            isSettled: false,
          }),
        );
        const february = (await listing("2020-02")).items.find(
          (item) => item.recurringRuleId === own.recurringRuleId,
        );
        assert.equal(february?.displayAmount, 25.01);
        assert.equal(february?.isSettled, false);
      },
    );

    await t.test(
      "a settlement too small for its split is a client error and leaves no financial writes",
      async () => {
        const guest = await api.data<{ id: string }>(
          await api.request("/people", owner, "POST", { name: "Guest" }),
          201,
        );
        const own = await api.expense(owner, {
          amount: 10,
          dueDate: "2020-01-10",
          isSettled: false,
          splitShares: [
            { personId: owner.personId, amount: 5 },
            { personId: guest.id, amount: 5 },
          ],
        });
        const recurring = await api.expense(owner, {
          amount: 10,
          condition: "recurring",
          recurrenceFrequency: "monthly",
          isSettled: false,
          splitShares: [
            { personId: owner.personId, amount: 5 },
            { personId: guest.id, amount: 5 },
          ],
        });
        const before = await snapshot();
        await api.error(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [own.id],
            isSettled: true,
            settledDate: "2020-01-20",
            settledAmount: 0.01,
          }),
          400,
          "INVALID_SETTLEMENT_ALLOCATION",
        );
        await api.error(
          await api.request("/bills/2020-01/payments", owner, "POST", {
            billId: own.id,
            accountId: own.accountId,
            paidAt: "2020-01-20",
            amount: 0.01,
          }),
          400,
          "INVALID_SETTLEMENT_ALLOCATION",
        );
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            recurringRuleId: recurring.recurringRuleId,
            purchaseDate: "2020-01-10",
            isSettled: true,
            settledDate: "2020-01-20",
            settledAmount: 0.01,
          }),
          400,
          "INVALID_SETTLEMENT_ALLOCATION",
        );
        assert.deepEqual(await snapshot(), before);
      },
    );

    await t.test(
      "duplicate ids settle once, concurrent confirmations produce one event, and an invalid batch rolls back",
      async () => {
        const candidates = [
          await api.expense(owner, { isSettled: false }),
          await api.expense(owner, { isSettled: false }),
        ].sort((left, right) => left.id.localeCompare(right.id));
        // The repository locks and processes IDs in order: force a write before the failing row.
        const [pending, own] = candidates;
        const requests = await Promise.all(
          [1, 2].map(() =>
            api.request("/transactions/settlement", owner, "PATCH", {
              ids: [own.id, own.id],
              isSettled: true,
              settledDate: "2020-01-20",
            }),
          ),
        );
        assert.deepEqual(requests.map((response) => response.status).sort(), [200, 400]);
        for (const response of requests) {
          if (response.status === 200) {
            const result = await api.data<{ ids: string[] }>(response);
            assert.deepEqual(result.ids, [own.id]);
          } else await api.error(response, 400, "SETTLEMENT_ALREADY_CONFIRMED");
        }
        const events = await db.select().from(settlementEvents);
        assert.equal(
          events.filter((event) => event.transactionId === own.id && event.action === "confirm")
            .length,
          1,
        );
        const before = await snapshot();
        await api.error(
          await api.request("/transactions/settlement", owner, "PATCH", {
            ids: [pending.id, own.id],
            isSettled: true,
            settledDate: "2020-01-20",
          }),
          400,
          "SETTLEMENT_ALREADY_CONFIRMED",
        );
        assert.deepEqual(await snapshot(), before);
      },
    );

    await t.test(
      "invoice writes reject foreign cards, accounts and participants without changing balances",
      async () => {
        const account = await api.account(owner);
        const card = await api.data<{ id: string }>(
          await api.request("/cards", owner, "POST", {
            accountId: account.id,
            name: "Private card",
            brand: "visa",
            closingDay: 20,
            dueDay: 25,
            limit: 1000,
          }),
          201,
        );
        await api.expense(owner, {
          paymentMethod: "credit_card",
          cardId: card.id,
          accountId: null,
          amount: 50.01,
          invoicePeriod: "2020-01",
        });
        const path = `/invoices/${card.id}/2020-01`;
        const before = await (await api.request("/invoices?period=2020-01", owner)).text();
        const financialBefore = await snapshot();
        for (const [suffix, method, body] of [
          ["/dates", "PATCH", { closingDate: "2020-01-20", dueDate: "2020-01-25" }],
          ["/reopen", "POST", undefined],
          ["/adjustments", "POST", { amount: 20, date: "2020-01-15", personId: stranger.personId }],
          [
            "/payments",
            "POST",
            {
              accountId: foreignAccount.id,
              paidAt: "2020-01-20",
              allocations: [{ personId: stranger.personId, amount: 10 }],
            },
          ],
        ] as const)
          await api.error(await api.request(`${path}${suffix}`, stranger, method, body), 404);
        await api.error(
          await api.request(`${path}/payments`, owner, "POST", {
            accountId: foreignAccount.id,
            paidAt: "2020-01-20",
            allocations: [{ personId: owner.personId, amount: 10 }],
          }),
          404,
        );
        await api.error(
          await api.request(`${path}/payments`, owner, "POST", {
            accountId: account.id,
            paidAt: "2020-01-20",
            allocations: [{ personId: stranger.personId, amount: 10 }],
          }),
          400,
          "invalid_invoice_payment_amount",
        );
        assert.equal(await (await api.request("/invoices?period=2020-01", owner)).text(), before);
        assert.deepEqual(await snapshot(), financialBefore);
      },
    );

    await t.test(
      "invoice payments follow what the invoice owes when someone has a credit",
      async () => {
        const identity = await api.register();
        const account = await api.account(identity);
        const guest = await api.data<{ id: string }>(
          await api.request("/people", identity, "POST", { name: "Guest" }),
          201,
        );
        const period = "2020-01";
        const newCard = async () =>
          api.data<{ id: string }>(
            await api.request("/cards", identity, "POST", {
              accountId: account.id,
              name: "Card",
              brand: "visa",
              closingDay: 20,
              dueDay: 25,
              limit: 1000,
            }),
            201,
          );
        const buy = (cardId: string, personId: string, amount: number, invoicePeriod = period) =>
          api.expense(identity, {
            paymentMethod: "credit_card",
            accountId: null,
            cardId,
            personId,
            amount,
            invoicePeriod,
          });
        const refund = async (id: string, amount: number) =>
          api.data(
            await api.request(`/transactions/${id}/refunds`, identity, "POST", {
              amount,
              receivedAt: "2020-01-15",
              invoicePeriod: period,
            }),
            201,
          );
        const pay = (cardId: string, personId: string, amount: number) =>
          api.request(`/invoices/${cardId}/${period}/payments`, identity, "POST", {
            accountId: personId === identity.personId ? account.id : null,
            paidAt: "2020-01-25",
            allocations: [{ personId, amount }],
          });
        const read = async (cardId: string) => {
          const invoices = await api.data<DashboardInvoicesOutput>(
            await api.request(`/invoices?period=${period}`, identity),
          );
          const invoice = invoices.items.find((item) => item.cardId === cardId);
          const card = await api.data<{
            invoiceSummary: { status: string; paidAmount: number; remainingAmount: number };
          }>(await api.request(`/cards/${cardId}?period=${period}`, identity));
          const { status, paidAmount, remainingAmount } = card.invoiceSummary;
          assert.deepEqual(
            [invoice?.status, invoice?.paidAmount, invoice?.remainingAmount],
            [status, paidAmount, remainingAmount],
          );
          return { status, paidAmount, remainingAmount, people: invoice?.people ?? [] };
        };

        const credited = await newCard();
        await buy(credited.id, identity.personId, 100);
        const guestPurchase = await buy(credited.id, guest.id, 40, "2019-12");
        await refund(guestPurchase.id, 40);
        assert.equal((await read(credited.id)).remainingAmount, 60);
        await api.error(
          await pay(credited.id, identity.personId, 60.01),
          400,
          "invalid_invoice_payment_amount",
        );
        await api.data(await pay(credited.id, identity.personId, 60), 201);
        assert.equal((await read(credited.id)).status, "paid");
        await api.error(
          await pay(credited.id, identity.personId, 0.01),
          400,
          "invalid_invoice_payment_amount",
        );
        assert.equal((await read(credited.id)).status, "paid");

        const refunded = await newCard();
        const ownPurchase = await buy(refunded.id, identity.personId, 100);
        await buy(refunded.id, guest.id, 50);
        await api.data(await pay(refunded.id, identity.personId, 100), 201);
        await refund(ownPurchase.id, 30);
        const pending = await read(refunded.id);
        assert.deepEqual([pending.paidAmount, pending.remainingAmount], [100, 20]);
        assert.equal(
          pending.people.find((person) => person.personId === guest.id)?.remainingAmount,
          20,
        );
        await api.error(
          await pay(refunded.id, guest.id, 20.01),
          400,
          "invalid_invoice_payment_amount",
        );
        await api.data(await pay(refunded.id, guest.id, 20), 201);
        assert.deepEqual(
          [(await read(refunded.id)).status, (await read(refunded.id)).remainingAmount],
          ["paid", 0],
        );
      },
    );

    await t.test("the credit of an invoice reduces the next one in every reading", async () => {
      const identity = await api.register();
      const account = await api.account(identity);
      const card = await api.data<{ id: string }>(
        await api.request("/cards", identity, "POST", {
          accountId: account.id,
          name: "Card",
          brand: "visa",
          closingDay: 20,
          dueDay: 25,
          limit: 200,
        }),
        201,
      );
      const buy = (amount: number, invoicePeriod: string) =>
        api.expense(identity, {
          paymentMethod: "credit_card",
          accountId: null,
          cardId: card.id,
          invoicePeriod,
          amount,
        });
      const pay = async (period: string, amount: number) =>
        api.data(
          await api.request(`/invoices/${card.id}/${period}/payments`, identity, "POST", {
            accountId: account.id,
            paidAt: `${period}-25`,
            allocations: [{ personId: identity.personId, amount }],
          }),
          201,
        );
      const invoices = async (period: string) =>
        (
          await api.data<DashboardInvoicesOutput>(
            await api.request(`/invoices?period=${period}`, identity),
          )
        ).items.map((item) => [
          item.amount,
          item.carriedCredit,
          item.remainingAmount,
          item.people[0]?.remainingAmount,
          item.status,
        ]);
      const summary = async (period: string) => {
        const { invoiceSummary } = await api.data<{
          invoiceSummary: Record<string, number | string>;
        }>(await api.request(`/cards/${card.id}?period=${period}`, identity));
        return [
          invoiceSummary.amount,
          invoiceSummary.carriedCredit,
          invoiceSummary.remainingAmount,
          invoiceSummary.usedLimit,
          invoiceSummary.status,
        ];
      };
      const projected = async (period: string) =>
        (
          await api.data<DashboardSnapshotOutput>(
            await api.request(`/dashboard/snapshot?period=${period}`, identity),
          )
        ).metrics.projected.current;

      const returned = await buy(80, "2020-01");
      await pay("2020-01", 80);
      await api.data(
        await api.request(`/transactions/${returned.id}/refunds`, identity, "POST", {
          amount: 80,
          receivedAt: "2020-02-10",
          invoicePeriod: "2020-02",
        }),
        201,
      );
      await buy(100, "2020-03");
      await buy(10, "2020-04");

      assert.deepEqual(await invoices("2020-02"), []);
      assert.deepEqual(await summary("2020-02"), [0, 0, 0, 30, "closed"]);
      assert.deepEqual(await invoices("2020-03"), [[20, 80, 20, 20, "overdue"]]);
      assert.deepEqual(await summary("2020-03"), [20, 80, 20, 30, "overdue"]);
      assert.deepEqual(await invoices("2020-04"), [[10, 0, 10, 10, "overdue"]]);
      assert.equal(await projected("2020-03"), -100);

      // The limit check frees the credit too: 30 of 200 are in use.
      await buy(170, "2020-05");

      await pay("2020-03", 20);
      assert.deepEqual(await invoices("2020-03"), [[20, 80, 0, 0, "paid"]]);
      assert.deepEqual(await summary("2020-03"), [20, 80, 0, 180, "paid"]);
      assert.deepEqual(await invoices("2020-04"), [[10, 0, 10, 10, "overdue"]]);
      assert.equal(await projected("2020-03"), -100, "the credit is not expected twice");
    });

    await t.test("an invoice covered only by credit is not pending on the dashboard", async () => {
      for (const purchase of [30, 80]) {
        const identity = await api.register();
        const account = await api.account(identity);
        const card = await api.data<{ id: string }>(
          await api.request("/cards", identity, "POST", {
            accountId: account.id,
            name: "Card",
            brand: "visa",
            closingDay: 20,
            dueDay: 25,
            limit: 1000,
          }),
          201,
        );
        const buy = (amount: number, invoicePeriod: string) =>
          api.expense(identity, {
            paymentMethod: "credit_card",
            accountId: null,
            cardId: card.id,
            invoicePeriod,
            amount,
          });
        const read = async (period: string) => {
          const { metrics, paymentStatus } = await api.data<DashboardSnapshotOutput>(
            await api.request(`/dashboard/snapshot?period=${period}`, identity),
          );
          return [
            paymentStatus.expenses.confirmed,
            paymentStatus.expenses.pending,
            metrics.projected.current,
          ];
        };

        const returned = await buy(80, "2020-01");
        await api.data(
          await api.request(`/transactions/${returned.id}/refunds`, identity, "POST", {
            amount: 80,
            receivedAt: "2020-02-10",
            invoicePeriod: "2020-02",
          }),
          201,
        );
        // January is still open here, so nothing was ever paid on this card.
        await buy(purchase, "2020-03");
        assert.deepEqual(await read("2020-01"), [0, 80, -80]);
        assert.deepEqual(await read("2020-03"), [purchase, 0, -purchase]);

        // One cent above the credit is owed, and the whole invoice is pending again.
        await buy(80 - purchase + 0.01, "2020-03");
        assert.deepEqual(await read("2020-03"), [0, 80.01, -80.01]);
      }
    });

    await t.test("an invoice covered by a refund reads as paid until it owes again", async () => {
      const identity = await api.register();
      const account = await api.account(identity);
      const guest = await api.data<{ id: string }>(
        await api.request("/people", identity, "POST", { name: "Guest" }),
        201,
      );
      const card = await api.data<{ id: string }>(
        await api.request("/cards", identity, "POST", {
          accountId: account.id,
          name: "Card",
          brand: "visa",
          closingDay: 20,
          dueDay: 25,
          limit: 1000,
        }),
        201,
      );
      const onCard = {
        paymentMethod: "credit_card",
        accountId: null,
        cardId: card.id,
        invoicePeriod: "2020-01",
      };
      const purchase = await api.expense(identity, {
        ...onCard,
        condition: "installment",
        installmentCount: 2,
        amount: 200,
      });
      await api.expense(identity, { ...onCard, personId: guest.id, amount: 20 });
      await api.data(
        await api.request(`/invoices/${card.id}/2020-01/payments`, identity, "POST", {
          accountId: account.id,
          paidAt: "2020-01-25",
          allocations: [{ personId: identity.personId, amount: 100 }],
        }),
        201,
      );
      const refund = async (amount: number) =>
        api.data<{ id: string }>(
          await api.request(`/transactions/${purchase.id}/refunds`, identity, "POST", {
            amount,
            receivedAt: "2020-01-15",
            invoicePeriod: "2020-01",
          }),
          201,
        );
      const read = async () => {
        const cardOutput = await api.data<{
          invoiceSummary: { status: string; remainingAmount: number };
        }>(await api.request(`/cards/${card.id}?period=2020-01`, identity));
        const dashboard = await api.data<DashboardSnapshotOutput>(
          await api.request("/dashboard/snapshot?period=2020-01", identity),
        );
        const report = await api.data<InstallmentsReportOutput>(
          await api.request("/reports/installments", identity),
        );
        return {
          status: cardOutput.invoiceSummary.status,
          remaining: cardOutput.invoiceSummary.remainingAmount,
          pending: dashboard.paymentStatus.expenses.pending,
          projected: dashboard.metrics.projected.current,
          installments: report.groups[0]?.installments.map((item) => item.status),
        };
      };
      const owing = {
        status: "overdue",
        remaining: 20,
        pending: 100,
        projected: -100,
        installments: ["pending", "pending"],
      };
      const covered = {
        status: "paid",
        remaining: 0,
        pending: 0,
        projected: -100,
        installments: ["paid", "pending"],
      };

      assert.deepEqual(await read(), owing);
      const { id: refundId } = await refund(30);
      assert.deepEqual(await read(), covered);
      await api.data(await api.request(`/transactions/${refundId}`, identity, "DELETE"));
      assert.deepEqual(await read(), owing);

      await refund(20);
      await refund(10);
      assert.deepEqual(await read(), covered);
      await api.expense(identity, {
        ...onCard,
        invoicePeriod: undefined,
        condition: "recurring",
        recurrenceFrequency: "monthly",
        amount: 25,
      });
      const { status, remaining, installments } = await read();
      assert.deepEqual(
        { status, remaining, installments },
        { status: "overdue", remaining: 15, installments: ["pending", "pending"] },
      );
    });

    await t.test(
      "copying a split expense preserves tags and responsibilities without changing the original",
      async () => {
        const tag = await api.data<{ id: string }>(
          await api.request("/tags", owner, "POST", { name: "Copy expense" }),
          201,
        );
        const guest = await api.data<{ id: string }>(
          await api.request("/people", owner, "POST", { name: "Copy guest" }),
          201,
        );
        const source = await api.expense(owner, {
          amount: 100.01,
          isSettled: false,
          tagIds: [tag.id],
          note: "Copy note",
          splitShares: [
            { personId: owner.personId, amount: 60.01 },
            { personId: guest.id, amount: 40 },
          ],
        });
        const before = await get(source.id);
        const copied = await api.data<TransactionOutput>(
          await api.request(`/transactions/${source.id}/copy`, owner, "POST"),
          201,
        );
        assert.notEqual(copied.id, source.id);
        assert.equal(copied.displayAmount, 100.01);
        assert.equal(copied.name, `${source.name} (cópia)`);
        const details = await get(copied.id);
        assert.deepEqual(details.tagIds, [tag.id]);
        assert.equal(details.note, "Copy note");
        assert.deepEqual(
          details.splitShares.map((share) => [share.personId, share.amount]).sort(),
          [
            [owner.personId, 60.01],
            [guest.id, 40],
          ].sort(),
        );
        assert.deepEqual(await get(source.id), before);
        const snapshotBeforeRejection = await snapshot();
        await api.error(
          await api.request(`/transactions/${source.id}/copy`, stranger, "POST"),
          404,
        );
        assert.deepEqual(await snapshot(), snapshotBeforeRejection);
      },
    );

    await t.test(
      "copying a recurring rule creates a new series without inheriting occurrence settlements",
      async () => {
        const tag = await api.data<{ id: string }>(
          await api.request("/tags", owner, "POST", { name: "Copy recurring" }),
          201,
        );
        const source = await api.expense(owner, {
          amount: 25.01,
          purchaseDate: "2026-10-01",
          condition: "recurring",
          recurrenceFrequency: "monthly",
          recurrenceEndDate: "2026-12-01",
          isSettled: false,
          tagIds: [tag.id],
        });
        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            recurringRuleId: source.recurringRuleId,
            purchaseDate: "2026-10-01",
            isSettled: true,
            settledDate: "2026-10-02",
            settledAmount: 24.99,
          }),
        );
        const originalRows = await snapshot();
        const copied = await api.data<TransactionOutput>(
          await api.request(
            `/transactions/recurring-rules/${source.recurringRuleId}/copy`,
            owner,
            "POST",
          ),
          201,
        );
        assert.ok(copied.recurringRuleId);
        assert.notEqual(copied.recurringRuleId, source.recurringRuleId);
        assert.equal(copied.displayAmount, 25.01);
        assert.equal(copied.isSettled, false);
        assert.deepEqual(copied.tagIds, [tag.id]);
        const rules = await db.select().from(recurringTransactionRules);
        const originalRule = rules.find((rule) => rule.id === source.recurringRuleId);
        const copyRule = rules.find((rule) => rule.id === copied.recurringRuleId);
        assert.ok(originalRule && copyRule);
        assert.notEqual(copyRule.seriesId, originalRule.seriesId);
        assert.equal(copyRule.recurrenceEndDate?.toISOString().slice(0, 10), "2026-12-01");
        const occurrences = await db.select().from(recurringTransactionOccurrences);
        assert.equal(
          occurrences.filter((row) => row.recurringSeriesId === copyRule.seriesId).length,
          0,
        );
        // Every old row remains byte-for-byte equal; the copy only adds a rule and its series links.
        const after = await snapshot();
        for (const [index, rows] of originalRows.entries()) {
          for (const row of rows) assert.ok(after[index].includes(row));
        }
        const beforeRejection = await snapshot();
        await api.error(
          await api.request(
            `/transactions/recurring-rules/${source.recurringRuleId}/copy`,
            stranger,
            "POST",
          ),
          404,
        );
        assert.deepEqual(await snapshot(), beforeRejection);
      },
    );

    await t.test(
      "copying any rounded installment preserves the purchase total in a separate series",
      async () => {
        const source = await api.expense(owner, {
          amount: 100.01,
          condition: "installment",
          installmentCount: 3,
          isSettled: false,
        });
        assert.ok(source.seriesId);
        const { findInstallmentSeriesByIdForUser } = await import(
          "./repositories/transactions.repository"
        );
        assert.deepEqual(await findInstallmentSeriesByIdForUser(source.seriesId, owner.id), {
          originalAmount: "100.01",
        });
        assert.equal(
          await findInstallmentSeriesByIdForUser(source.seriesId, stranger.id),
          undefined,
        );
        const original = (await Promise.all(["2020-01", "2020-02", "2020-03"].map(listing)))
          .flatMap((result) => result.items)
          .filter((item) => item.seriesId === source.seriesId);
        assert.deepEqual(
          original.map((item) => item.displayAmount),
          [33.34, 33.34, 33.33],
        );
        for (const item of [original[0], original[2]]) {
          const copy = await api.data<TransactionOutput>(
            await api.request(`/transactions/${item.id}/copy`, owner, "POST"),
            201,
          );
          assert.notEqual(copy.seriesId, source.seriesId);
          const copies = (await db.select().from(transactions)).filter(
            (row) => row.seriesId === copy.seriesId,
          );
          assert.equal(copies.length, 3);
          assert.equal(
            copies.reduce(
              (total, row) => total + Math.round(Math.abs(Number(row.amount)) * 100),
              0,
            ),
            10001,
          );
        }
        const originalAfter = (await db.select().from(transactions)).filter(
          (row) => row.seriesId === source.seriesId,
        );
        assert.equal(
          originalAfter.reduce(
            (total, row) => total + Math.round(Math.abs(Number(row.amount)) * 100),
            0,
          ),
          10001,
        );
      },
    );

    await t.test(
      "copying mixed-owner budgets preserves all existing limits and creates no target",
      async () => {
        const source = await api.data<{ id: string }>(
          await api.request("/budgets", owner, "POST", {
            categoryId: owner.expenseCategoryId,
            period: "2019-12",
            amount: 100.01,
          }),
          201,
        );
        const foreign = await api.data<{ id: string }>(
          await api.request("/budgets", stranger, "POST", {
            categoryId: stranger.expenseCategoryId,
            period: "2019-12",
            amount: 200.02,
          }),
          201,
        );
        await api.error(
          await api.request("/budgets/copy-previous", owner, "POST", {
            period: "2020-01",
            sourceBudgetIds: [source.id, foreign.id],
          }),
          400,
          "invalid_source_budgets",
        );
        const result = await api.data<{ items: unknown[] }>(
          await api.request("/budgets?period=2020-01", owner),
        );
        assert.deepEqual(result.items, []);
        const preserved = await api.data<{ amount: number }>(
          await api.request(`/budgets/${foreign.id}`, stranger),
        );
        assert.equal(preserved.amount, 200.02);
      },
    );

    await t.test(
      "parent category budgets include subcategory actual and recurring spending and deduplicate sub-limits",
      async () => {
        const budgetOwner = await api.register();
        const account = await api.account(budgetOwner);
        const parent = await api.data<{ id: string }>(
          await api.request("/categories", budgetOwner, "POST", {
            name: "Saúde Integrada",
            type: "expense",
            icon: "heart-pulse",
          }),
          201,
        );
        const wellness = await api.data<{ id: string }>(
          await api.request("/categories", budgetOwner, "POST", {
            name: "Bem-estar Integrado",
            type: "expense",
            icon: "heart",
            parentId: parent.id,
          }),
          201,
        );
        const pharmacy = await api.data<{ id: string }>(
          await api.request("/categories", budgetOwner, "POST", {
            name: "Farmácia Integrada",
            type: "expense",
            icon: "pill",
            parentId: parent.id,
          }),
          201,
        );

        await api.data(
          await api.request("/budgets", budgetOwner, "POST", {
            categoryId: parent.id,
            period: "2020-08",
            amount: 500,
          }),
          201,
        );
        await api.data(
          await api.request("/budgets", budgetOwner, "POST", {
            categoryId: wellness.id,
            period: "2020-08",
            amount: 180,
          }),
          201,
        );

        for (const [name, categoryId, amount] of [
          ["Consulta", parent.id, 50],
          ["Pilates", wellness.id, 150],
          ["Remédios", pharmacy.id, 75],
        ] as const) {
          await api.data(
            await api.request("/transactions", budgetOwner, "POST", {
              type: "expense",
              paymentMethod: "pix",
              name,
              amount,
              purchaseDate: "2020-08-10",
              personId: budgetOwner.personId,
              categoryId,
              accountId: account.id,
              isSettled: true,
              settledDate: "2020-08-10",
            }),
            201,
          );
        }

        await api.data(
          await api.request("/transactions", budgetOwner, "POST", {
            type: "expense",
            condition: "recurring",
            recurrenceFrequency: "monthly",
            paymentMethod: "pix",
            name: "Academia mensal",
            amount: 50,
            purchaseDate: "2020-08-15",
            personId: budgetOwner.personId,
            categoryId: wellness.id,
            accountId: account.id,
          }),
          201,
        );

        const overview = await api.data<{
          allocatedAmount: number;
          actualSpentAmount: number;
          projectedAmount: number;
          committedAmount: number;
          availableAmount: number;
          exceededAmount: number;
          warningCount: number;
          unbudgetedCommittedAmount: number;
          unbudgetedItems: Array<{ categoryId: string | null; committedAmount: number }>;
          items: Array<{
            categoryId: string;
            actualSpentAmount: number;
            projectedAmount: number;
            committedAmount: number;
            exceededAmount: number;
            status: string;
          }>;
        }>(await api.request("/budgets?period=2020-08", budgetOwner));

        const parentBudget = overview.items.find((item) => item.categoryId === parent.id);
        const wellnessBudget = overview.items.find((item) => item.categoryId === wellness.id);

        assert.deepEqual(
          [
            parentBudget?.actualSpentAmount,
            parentBudget?.projectedAmount,
            parentBudget?.committedAmount,
            parentBudget?.status,
          ],
          [275, 50, 325, "onTrack"],
        );
        assert.deepEqual(
          [
            wellnessBudget?.actualSpentAmount,
            wellnessBudget?.projectedAmount,
            wellnessBudget?.committedAmount,
            wellnessBudget?.exceededAmount,
            wellnessBudget?.status,
          ],
          [150, 50, 200, 20, "exceeded"],
        );
        assert.deepEqual(
          [
            overview.allocatedAmount,
            overview.actualSpentAmount,
            overview.projectedAmount,
            overview.committedAmount,
            overview.availableAmount,
            overview.exceededAmount,
            overview.warningCount,
            overview.unbudgetedCommittedAmount,
          ],
          [500, 275, 50, 325, 175, 0, 1, 0],
        );
        assert.deepEqual(overview.unbudgetedItems, []);
      },
    );

    await t.test(
      "a recurring transfer moves money only when each occurrence is settled",
      async () => {
        const source = await api.account(owner);
        const destination = await api.account(owner);
        await api.data(
          await api.request("/transactions", owner, "POST", {
            type: "income",
            paymentMethod: "pix",
            name: "Salary",
            amount: 1000,
            purchaseDate: "2020-01-05",
            personId: owner.personId,
            categoryId: owner.incomeCategoryId,
            accountId: source.id,
            isSettled: true,
            settledDate: "2020-01-05",
          }),
          201,
        );
        type AccountSummary = { id: string; summary: Record<string, number | string> };
        async function summaries(period: string, ids: string[]) {
          const accounts = await api.data<AccountSummary[]>(
            await api.request(`/accounts?period=${period}`, owner),
          );
          return ids.map((id) => accounts.find((account) => account.id === id)?.summary);
        }
        async function balances() {
          return (await summaries("2020-03", [source.id, destination.id])).map(
            (summary) => summary?.balance,
          );
        }
        const transferBody = {
          type: "transfer",
          condition: "recurring",
          recurrenceFrequency: "monthly",
          recurrenceEndDate: "2020-03-15",
          paymentMethod: "bank_transfer",
          name: "Reserve",
          amount: 300.01,
          purchaseDate: "2020-01-15",
          personId: owner.personId,
          sourceAccountId: source.id,
          destinationAccountId: destination.id,
        };
        await api.error(
          await api.request("/transactions", owner, "POST", {
            ...transferBody,
            condition: "installment",
            installmentCount: 2,
            recurrenceFrequency: undefined,
            recurrenceEndDate: undefined,
          }),
          400,
        );
        await api.error(
          await api.request("/transactions", owner, "POST", {
            ...transferBody,
            destinationAccountId: foreignAccount.id,
          }),
          404,
        );
        const created = await api.data<TransactionOutput>(
          await api.request("/transactions", owner, "POST", transferBody),
          201,
        );
        assert.ok(created.recurringRuleId);
        assert.deepEqual(await balances(), [1000, 0], "pending occurrences do not move money");

        const january = (await listing("2020-01")).items.filter(
          (item) => item.recurringRuleId === created.recurringRuleId,
        );
        assert.deepEqual(
          january.map((item) => [item.type, item.transferLeg, item.amount, item.isSettled]),
          [["transfer", "both", 300.01, false]],
          "people read one entry per occurrence",
        );
        const sourceStatement = await api.data<{ items: TransactionOutput[] }>(
          await api.request(
            `/transactions?period=2020-01&pageSize=100&accountIds=${source.id}`,
            owner,
          ),
        );
        assert.deepEqual(
          sourceStatement.items
            .filter((item) => item.recurringRuleId === created.recurringRuleId)
            .map((item) => [item.accountId, item.amount]),
          [[source.id, -300.01]],
          "an account view keeps the signed leg",
        );

        const settle = {
          recurringRuleId: created.recurringRuleId,
          purchaseDate: "2020-01-15",
          isSettled: true,
          settledDate: "2020-01-15",
        };
        const before = await snapshot();
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...settle,
            settledAmount: 299,
          }),
          400,
          "SETTLEMENT_UNSUPPORTED",
        );
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...settle,
            accountId: destination.id,
          }),
          400,
          "SETTLEMENT_UNSUPPORTED",
        );
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", stranger, "PATCH", {
            ...settle,
          }),
          404,
        );
        assert.deepEqual(await snapshot(), before);

        await api.data(
          await api.request(
            "/transactions/recurring-occurrences/settlement",
            owner,
            "PATCH",
            settle,
          ),
        );
        assert.deepEqual(await balances(), [699.99, 300.01]);

        // The same movement registered as a single transfer must report identical summaries.
        const singleSource = await api.account(owner);
        const singleDestination = await api.account(owner);
        await api.data(
          await api.request("/transactions", owner, "POST", {
            type: "income",
            paymentMethod: "pix",
            name: "Salary",
            amount: 1000,
            purchaseDate: "2020-01-05",
            personId: owner.personId,
            categoryId: owner.incomeCategoryId,
            accountId: singleSource.id,
            isSettled: true,
            settledDate: "2020-01-05",
          }),
          201,
        );
        await api.data(
          await api.request("/transactions", owner, "POST", {
            ...transferBody,
            condition: "single",
            recurrenceFrequency: undefined,
            recurrenceEndDate: undefined,
            sourceAccountId: singleSource.id,
            destinationAccountId: singleDestination.id,
            isSettled: true,
          }),
          201,
        );
        assert.deepEqual(
          await summaries("2020-01", [source.id, destination.id]),
          await summaries("2020-01", [singleSource.id, singleDestination.id]),
          "a settled recurring occurrence reports like a single transfer",
        );

        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...settle,
            purchaseDate: "2020-02-15",
            settledDate: "2020-02-15",
          }),
        );
        assert.deepEqual(await balances(), [399.98, 600.02]);

        await api.error(
          await api.request(
            `/transactions/recurring-rules/${created.recurringRuleId}`,
            owner,
            "PUT",
            {
              ...transferBody,
              sourceAccountId: destination.id,
              destinationAccountId: source.id,
            },
          ),
          400,
          "SETTLEMENT_REQUIRES_UNDO",
        );

        const large = await api.data<TransactionOutput>(
          await api.request("/transactions", owner, "POST", {
            ...transferBody,
            name: "Too large",
            amount: 500,
          }),
          201,
        );
        await api.error(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...settle,
            recurringRuleId: large.recurringRuleId,
          }),
          400,
          "INSUFFICIENT_TRANSFER_BALANCE",
        );

        await api.data(
          await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
            ...settle,
            purchaseDate: "2020-02-15",
            isSettled: false,
          }),
        );
        assert.deepEqual(await balances(), [699.99, 300.01], "undo restores both accounts");

        // Editing from February on and stopping in March keep the confirmed January intact.
        await api.data(
          await api.request(
            `/transactions/recurring-rules/${created.recurringRuleId}?scope=future&occurrenceDate=2020-02-15`,
            owner,
            "PUT",
            { ...transferBody, amount: 350, purchaseDate: "2020-02-15" },
          ),
        );
        const amounts = async (period: string) =>
          (await listing(period)).items
            .filter(
              (item) => item.isRecurring && item.type === "transfer" && item.name === "Reserve",
            )
            .map((item) => [item.purchaseDate, item.amount, item.isSettled]);
        assert.deepEqual(await amounts("2020-01"), [["2020-01-15", 300.01, true]]);
        assert.deepEqual(await amounts("2020-02"), [["2020-02-15", 350, false]]);
        assert.deepEqual(await balances(), [699.99, 300.01], "a future edit keeps history");
        const [february] = (await listing("2020-02")).items.filter(
          (item) => item.isRecurring && item.type === "transfer" && item.name === "Reserve",
        );
        assert.ok(february?.recurringRuleId);
        await api.data(
          await api.request(
            `/transactions/recurring-rules/${february.recurringRuleId}/actions`,
            owner,
            "POST",
            { action: "stop", occurrenceDate: "2020-03-15" },
          ),
        );
        assert.deepEqual(await amounts("2020-03"), [], "stopping removes later occurrences");
        assert.deepEqual(await amounts("2020-01"), [["2020-01-15", 300.01, true]]);
        assert.deepEqual(await balances(), [699.99, 300.01]);
        const [occurrence] = await db
          .select()
          .from(recurringTransactionOccurrences)
          .where(
            and(
              eq(recurringTransactionOccurrences.userId, owner.id),
              eq(recurringTransactionOccurrences.purchaseDate, new Date("2020-01-15")),
            ),
          );
        assert.equal(occurrence?.accountId, null, "a transfer occurrence keeps its own accounts");
      },
    );

    await t.test("a biweekly series projects an occurrence every 14 days", async () => {
      const rule = await api.expense(owner, {
        name: "Biweekly",
        amount: 50,
        purchaseDate: "2020-01-06",
        condition: "recurring",
        recurrenceFrequency: "biweekly",
        isSettled: false,
      });
      assert.equal(rule.recurrenceFrequency, "biweekly");
      const dates = async (period: string) =>
        (await listing(period)).items
          .filter((item) => item.recurringRuleId === rule.recurringRuleId)
          .map((item) => item.purchaseDate);
      assert.deepEqual(await dates("2020-01"), ["2020-01-20", "2020-01-06"]);
      assert.deepEqual(await dates("2020-03"), ["2020-03-30", "2020-03-16", "2020-03-02"]);
      await api.data(
        await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
          recurringRuleId: rule.recurringRuleId,
          purchaseDate: "2020-01-20",
          isSettled: true,
          settledDate: "2020-01-20",
        }),
      );
      await api.error(
        await api.request("/transactions/recurring-occurrences/settlement", owner, "PATCH", {
          recurringRuleId: rule.recurringRuleId,
          purchaseDate: "2020-01-13",
          isSettled: true,
          settledDate: "2020-01-20",
        }),
        400,
        "INVALID_RECURRING_OCCURRENCE",
      );
    });
  });
});
