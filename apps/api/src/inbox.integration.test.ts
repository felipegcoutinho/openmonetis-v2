import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type {
  InboxItemSummaryOutput,
  InboxMatchesOutput,
  InboxMatchStatusOutput,
} from "@openmonetis/validators/inbox";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { createTestApiClient, type TestIdentity } from "./test-support/api-client";
import { withIntegrationDatabase } from "./test-support/integration-database";

test("inbox reconciliation links captures to existing transactions once, owned and reversible", {
  skip: process.env.INBOX_INTEGRATION_TEST !== "1",
}, async (t) => {
  await withIntegrationDatabase(async () => {
    const api = await createTestApiClient();
    const owner = await api.register();
    const stranger = await api.register();
    const { db, inboxItems, transactions } = await import("@openmonetis/db");
    const { eq } = await import("drizzle-orm");

    async function capture(identity: TestIdentity, overrides: Record<string, unknown> = {}) {
      const [item] = await db
        .insert(inboxItems)
        .values({
          userId: identity.id,
          sourceApp: "com.example.bank",
          sourceAppName: "Banco Example",
          originalText: "Compra aprovada de R$ 10,01",
          // 01:30 UTC on the 11th is still the 10th in Brazil.
          notificationTimestamp: new Date("2020-01-11T01:30:00.000Z"),
          parsedName: "Test purchase",
          parsedAmount: "10.01",
          clientId: randomUUID(),
          payloadFingerprint: "f".repeat(64),
          ...overrides,
        })
        .returning();
      assert.ok(item);
      return item;
    }

    const existing = await api.expense(owner);
    const foreignTransaction = await api.expense(stranger);
    assert.ok(existing.recordId && foreignTransaction.recordId);
    const existingId = existing.recordId;
    const first = await capture(owner);
    const second = await capture(owner);

    await t.test("matches find the owner's transaction on the Brazil calendar day", async () => {
      const matches = await api.data<InboxMatchesOutput>(
        await api.request(`/inbox/${first.id}/matches`, owner),
      );
      assert.equal(matches.status, "single");
      assert.deepEqual(
        matches.candidates.map((candidate) => [candidate.transactionId, candidate.dayDistance]),
        [[existing.recordId, 0]],
      );
      await api.error(await api.request(`/inbox/${first.id}/matches`, stranger), 404);
    });

    await t.test("the list page learns which captures have candidates", async () => {
      const unmatched = await capture(owner, { parsedAmount: "4321.00" });
      const statuses = await api.data<InboxMatchStatusOutput>(
        await api.request(`/inbox/matches?ids=${first.id},${unmatched.id}`, owner),
      );
      assert.deepEqual(
        statuses.items.map((item) => [item.id, item.status, item.candidateCount]).sort(),
        [
          [first.id, "single", 1],
          [unmatched.id, "none", 0],
        ].sort(),
      );
      const foreign = await api.data<InboxMatchStatusOutput>(
        await api.request(`/inbox/matches?ids=${first.id}`, stranger),
      );
      assert.deepEqual(foreign.items, [], "another user's captures are not reported");
      await api.error(await api.request("/inbox/matches?ids=not-a-uuid", owner), 400);
      await api.error(await api.request("/inbox/matches", owner), 400);
    });

    await t.test(
      "a past purchase registered as paid today matches by its purchase date",
      async () => {
        const paid = await api.expense(owner, { amount: 77.7, isSettled: true });
        const item = await capture(owner, { parsedAmount: "77.70" });
        const matches = await api.data<InboxMatchesOutput>(
          await api.request(`/inbox/${item.id}/matches`, owner),
        );
        assert.deepEqual(
          matches.candidates.map((candidate) => [
            candidate.transactionId,
            candidate.referenceDate,
            candidate.isSettled,
          ]),
          [[paid.recordId, "2020-01-10", true]],
        );
      },
    );

    await t.test("reconciling validates ownership of the capture and the transaction", async () => {
      await api.error(
        await api.request(`/inbox/${first.id}/process`, stranger, "POST", {
          transactionId: foreignTransaction.recordId,
        }),
        404,
      );
      await api.error(
        await api.request(`/inbox/${first.id}/process`, owner, "POST", {
          transactionId: foreignTransaction.recordId,
        }),
        404,
        "transaction_not_found",
      );
    });

    await t.test(
      "reconciling refuses what a capture cannot be, such as an incoming leg",
      async () => {
        const source = await api.account(owner);
        const destination = await api.account(owner);
        const transferName = `Transfer ${randomUUID()}`;
        await api.data(
          await api.request("/transactions", owner, "POST", {
            type: "transfer",
            paymentMethod: "bank_transfer",
            name: transferName,
            amount: 10.01,
            purchaseDate: "2020-01-10",
            personId: owner.personId,
            sourceAccountId: source.id,
            destinationAccountId: destination.id,
            isSettled: false,
          }),
          201,
        );
        const legs = await db
          .select({ id: transactions.id, amount: transactions.amount })
          .from(transactions)
          .where(eq(transactions.name, transferName));
        const incoming = legs.find((leg) => Number(leg.amount) > 0);
        const outgoing = legs.find((leg) => Number(leg.amount) < 0);
        assert.ok(incoming && outgoing);
        await api.error(
          await api.request(`/inbox/${first.id}/process`, owner, "POST", {
            transactionId: incoming.id,
          }),
          400,
          "inbox_transaction_not_reconcilable",
        );
        const matches = await api.data<InboxMatchesOutput>(
          await api.request(`/inbox/${first.id}/matches`, owner),
        );
        const offered = matches.candidates.map((candidate) => candidate.transactionId);
        assert.ok(offered.includes(outgoing.id), "the outgoing leg is offered");
        assert.ok(!offered.includes(incoming.id), "the incoming leg is never offered");
        await db.delete(transactions).where(eq(transactions.name, transferName));
      },
    );

    await t.test("a transaction holds a single capture and leaves the matches", async () => {
      const processed = await api.data<InboxItemSummaryOutput>(
        await api.request(`/inbox/${first.id}/process`, owner, "POST", {
          transactionId: existing.recordId,
        }),
      );
      assert.equal(processed.status, "processed");
      assert.equal(processed.resolution, "reconciled");
      assert.equal(processed.transactionId, existing.recordId);

      await api.error(
        await api.request(`/inbox/${second.id}/process`, owner, "POST", {
          transactionId: existing.recordId,
        }),
        409,
        "inbox_transaction_already_linked",
      );
      const matches = await api.data<InboxMatchesOutput>(
        await api.request(`/inbox/${second.id}/matches`, owner),
      );
      assert.deepEqual(matches, { status: "none", candidates: [] });
    });

    await t.test("unlinking returns the capture to pending and keeps the transaction", async () => {
      await api.error(await api.request(`/inbox/${first.id}/unlink`, stranger, "POST"), 404);
      const unlinked = await api.data<InboxItemSummaryOutput>(
        await api.request(`/inbox/${first.id}/unlink`, owner, "POST"),
      );
      assert.equal(unlinked.status, "pending");
      assert.equal(unlinked.resolution, null);
      assert.equal(unlinked.transactionId, null);
      const [kept] = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.id, existingId));
      assert.ok(kept);
      await api.error(
        await api.request(`/inbox/${first.id}/unlink`, owner, "POST"),
        409,
        "inbox_item_not_reconciled",
      );
    });

    await t.test("a capture that created its transaction cannot be unlinked", async () => {
      const created = await capture(owner, { parsedAmount: "42.00" });
      const account = await api.account(owner);
      await api.data<TransactionOutput>(
        await api.request(`/inbox/${created.id}/confirm`, owner, "POST", {
          type: "expense",
          paymentMethod: "pix",
          name: "Captured purchase",
          amount: 42,
          purchaseDate: "2020-01-10",
          personId: owner.personId,
          categoryId: owner.expenseCategoryId,
          accountId: account.id,
        }),
        201,
      );
      const [row] = await db.select().from(inboxItems).where(eq(inboxItems.id, created.id));
      assert.equal(row?.status, "processed");
      assert.equal(row?.resolution, "created");
      await api.error(
        await api.request(`/inbox/${created.id}/unlink`, owner, "POST"),
        409,
        "inbox_item_not_reconciled",
      );
    });

    await t.test("the database refuses a processed capture without its resolution", async () => {
      await assert.rejects(
        db
          .update(inboxItems)
          .set({ status: "processed", processedAt: new Date(), resolution: null })
          .where(eq(inboxItems.id, second.id)),
        (error: { cause?: { code?: string } }) => error.cause?.code === "23514",
      );
    });
  });
});
