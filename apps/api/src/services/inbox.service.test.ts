import assert from "node:assert/strict";
import test from "node:test";
import type { TransactionOutput } from "@openmonetis/validators/transactions";
import { badRequest } from "../utils/errors";
import {
  createInboxService,
  type InboxItemRecord,
  type InboxRepository,
  type InboxSuggestedConfirmationContext,
} from "./inbox.service";
import type { InboxRuleRecord } from "./inbox-rules.service";

const now = new Date("2026-08-10T12:00:00.000Z");
const userId = "00000000-0000-4000-8000-000000000001";
const deviceTokenId = "00000000-0000-4000-8000-000000000002";
const inboxId = "00000000-0000-4000-8000-000000000003";

function createRecord(overrides: Partial<InboxItemRecord> = {}): InboxItemRecord {
  return {
    id: inboxId,
    userId,
    deviceTokenId,
    sourceApp: "com.example.bank",
    sourceAppName: "Banco Example",
    originalTitle: "Compra aprovada",
    originalText: "Compra de R$ 10,00",
    notificationTimestamp: now,
    parsedName: "Compra",
    parsedAmount: "10.00",
    clientId: "notification-1",
    payloadFingerprint: "fingerprint",
    status: "pending",
    transactionId: null,
    resolution: null,
    processedAt: null,
    discardedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createRepository(overrides: Partial<InboxRepository> = {}): InboxRepository {
  return {
    insertOrFind: async (draft) => ({
      record: createRecord({ ...draft, payloadFingerprint: draft.payloadFingerprint }),
      duplicate: false,
    }),
    listForUser: async () => ({
      items: [],
      sourceApps: [],
      notificationDates: [],
      total: 0,
      counts: { pending: 0, processed: 0, discarded: 0 },
      pendingAmountItems: [],
      activeCards: [],
      activeAccounts: [],
    }),
    listRuleCandidatesForUser: async () => [],
    snapshotForUser: async () => ({ items: [], pendingCount: 0 }),
    findByIdForUser: async () => null,
    findReconciliationTargetForUser: async () => null,
    transitionForUser: async () => null,
    unlinkForUser: async () => null,
    listPendingByIdsForUser: async () => [],
    listReconciliationCandidatesForUser: async () => [],
    deleteForUser: async () => false,
    deleteByStatusForUser: async () => 0,
    ...overrides,
  };
}

function input(clientId = "notification-1") {
  return {
    sourceApp: "com.example.bank",
    sourceAppName: " Banco   Example ",
    originalTitle: "Compra aprovada",
    originalText: "Compra de R$ 10,00",
    notificationTimestamp: now.toISOString(),
    timestampFormatVersion: 2 as const,
    parsedName: "Compra",
    parsedAmount: 10,
    clientId,
  };
}

test("legacy Companion timestamps are interpreted as Brazil wall-clock time", async () => {
  let receivedTimestamp: Date | null = null;
  const service = createInboxService(
    createRepository({
      insertOrFind: async (draft) => {
        receivedTimestamp = draft.notificationTimestamp;
        return {
          record: createRecord({ ...draft }),
          duplicate: false,
        };
      },
    }),
    { now: () => now },
  );

  const legacyInput = input();
  const { timestampFormatVersion: _version, ...withoutVersion } = legacyInput;
  await service.ingest(
    { ...withoutVersion, notificationTimestamp: "2026-08-10T09:00:00.000Z" },
    { userId, deviceTokenId },
  );

  assert.equal((receivedTimestamp as Date | null)?.toISOString(), now.toISOString());
});

test("inbox ingestion derives a stable fingerprint and accepts idempotent duplicates", async () => {
  let firstFingerprint = "";
  const repository = createRepository({
    insertOrFind: async (draft) => {
      firstFingerprint ||= draft.payloadFingerprint;
      return {
        record: createRecord({ ...draft, payloadFingerprint: firstFingerprint }),
        duplicate: firstFingerprint === draft.payloadFingerprint,
      };
    },
  });
  const service = createInboxService(repository, { now: () => now });

  const first = await service.ingest(input(), { userId, deviceTokenId });
  const duplicate = await service.ingest(input(), { userId, deviceTokenId });

  assert.equal(first.id, inboxId);
  assert.equal(duplicate.duplicate, true);
  assert.match(firstFingerprint, /^[a-f0-9]{64}$/);
});

test("batch ingestion exposes only expected application error codes", async () => {
  const service = createInboxService(
    createRepository({
      insertOrFind: async (draft) => {
        if (draft.clientId === "database-error") {
          throw Object.assign(new Error("database detail"), { code: "23505" });
        }
        return {
          record: createRecord({ ...draft, payloadFingerprint: "different" }),
          duplicate: true,
        };
      },
    }),
    { now: () => now },
  );

  const conflictResults = await service.ingestBatch([input("known-conflict")], {
    userId,
    deviceTokenId,
  });
  assert.deepEqual(conflictResults, [
    {
      clientId: "known-conflict",
      serverId: null,
      success: false,
      error: "inbox_idempotency_conflict",
    },
  ]);

  await assert.rejects(
    service.ingestBatch([input("database-error")], { userId, deviceTokenId }),
    /database detail/,
  );
});

test("processing validates transaction ownership and uses a compare-and-set transition", async () => {
  const transactionId = "00000000-0000-4000-8000-000000000004";
  let transitionUserId = "";
  const service = createInboxService(
    createRepository({
      findByIdForUser: async () => createRecord(),
      findReconciliationTargetForUser: async (id, ownerId) =>
        id === transactionId && ownerId === userId
          ? { origin: "regular", type: "expense", amount: "-12.50" }
          : null,
      transitionForUser: async (transition) => {
        transitionUserId = transition.userId;
        return createRecord({
          status: transition.targetStatus,
          transactionId: transition.transactionId ?? null,
          resolution: transition.resolution ?? null,
          processedAt: transition.changedAt,
        });
      },
    }),
    { now: () => now },
  );

  const processed = await service.process(inboxId, transactionId, userId);
  assert.equal(processed.status, "processed");
  assert.equal(processed.transactionId, transactionId);
  assert.equal(processed.resolution, "reconciled");
  assert.equal(transitionUserId, userId);
});

test("processing refuses a transaction already linked to another capture", async () => {
  const service = createInboxService(
    createRepository({
      findByIdForUser: async () => createRecord(),
      findReconciliationTargetForUser: async () => ({
        origin: "regular",
        type: "expense",
        amount: "-12.50",
      }),
      transitionForUser: async () => "transaction_already_linked",
    }),
    { now: () => now },
  );

  await assert.rejects(service.process(inboxId, "00000000-0000-4000-8000-000000000004", userId), {
    status: 409,
    code: "inbox_transaction_already_linked",
  });
});

test("only captures reconciled with an existing transaction can be unlinked", async () => {
  let unlinked = 0;
  for (const [record, allowed] of [
    [createRecord({ status: "processed", resolution: "reconciled", processedAt: now }), true],
    [createRecord({ status: "processed", resolution: "created", processedAt: now }), false],
    [createRecord(), false],
  ] as const) {
    const service = createInboxService(
      createRepository({
        findByIdForUser: async () => record,
        unlinkForUser: async (input) => {
          assert.equal(input.userId, userId);
          unlinked += 1;
          return createRecord();
        },
      }),
      { now: () => now },
    );
    if (allowed) {
      const result = await service.unlink(inboxId, userId);
      assert.equal(result.status, "pending");
      assert.equal(result.resolution, null);
    } else {
      await assert.rejects(service.unlink(inboxId, userId), {
        status: 409,
        code: "inbox_item_not_reconciled",
      });
    }
  }
  assert.equal(unlinked, 1);
});

test("unlinking reports a concurrent change instead of overwriting it", async () => {
  const service = createInboxService(
    createRepository({
      findByIdForUser: async () =>
        createRecord({ status: "processed", resolution: "reconciled", processedAt: now }),
      unlinkForUser: async () => null,
    }),
    { now: () => now },
  );
  await assert.rejects(service.unlink(inboxId, userId), { code: "inbox_item_state_conflict" });
});

test("matches search a Brazil-day window around the capture and rank by effective values", async () => {
  let window: { amounts: number[]; from: string; to: string; limit: number } | null = null;
  const service = createInboxService(
    createRepository({
      // 01:30 UTC is still the previous day in Brazil.
      findByIdForUser: async () =>
        createRecord({
          notificationTimestamp: new Date("2026-08-10T01:30:00.000Z"),
          parsedName: "Padaria Pão Quente",
          parsedAmount: "12.50",
        }),
      listReconciliationCandidatesForUser: async (ownerId, input) => {
        assert.equal(ownerId, userId);
        window = input;
        return [
          {
            id: "bakery",
            name: "Padaria pão quente",
            type: "expense",
            paymentMethod: "debit_card",
            amount: "-12.50",
            purchaseDate: new Date("2026-08-09T00:00:00.000Z"),
            isSettled: true,
            settledAmount: null,
            settledDate: null,
            accountName: "Conta corrente",
            cardName: null,
          },
          {
            id: "adjusted",
            name: "Boleto",
            type: "expense",
            paymentMethod: "boleto",
            amount: "-10.00",
            purchaseDate: new Date("2026-08-01T00:00:00.000Z"),
            isSettled: true,
            settledAmount: "12.50",
            settledDate: new Date("2026-08-11T00:00:00.000Z"),
            accountName: "Conta corrente",
            cardName: null,
          },
        ];
      },
    }),
    { now: () => now },
  );

  const result = await service.listMatches(inboxId, userId);
  assert.deepEqual(window, { amounts: [12.5], from: "2026-08-06", to: "2026-08-12", limit: 50 });
  assert.equal(result.status, "single");
  assert.deepEqual(
    result.candidates.map((candidate) => [candidate.transactionId, candidate.dayDistance]),
    [
      ["bakery", 0],
      ["adjusted", 2],
    ],
  );
  assert.equal(result.candidates[0]?.amount, 12.5);
});

test("matches are not offered for processed captures and are empty without an amount", async () => {
  const processed = createInboxService(
    createRepository({
      findByIdForUser: async () =>
        createRecord({ status: "processed", resolution: "created", processedAt: now }),
    }),
  );
  await assert.rejects(processed.listMatches(inboxId, userId), { status: 409 });

  let searched = false;
  const withoutAmount = createInboxService(
    createRepository({
      findByIdForUser: async () => createRecord({ parsedAmount: null }),
      listReconciliationCandidatesForUser: async () => {
        searched = true;
        return [];
      },
    }),
  );
  assert.deepEqual(await withoutAmount.listMatches(inboxId, userId), {
    status: "none",
    candidates: [],
  });
  assert.equal(searched, false);
});

test("confirmation delegates transaction creation with the inbox identity and timestamp", async () => {
  let receivedInboxItemId = "";
  let receivedUserId = "";
  let receivedConfirmedAt: Date | null = null;
  const expected = { recordId: "00000000-0000-4000-8000-000000000004" } as TransactionOutput;
  const service = createInboxService(
    createRepository({ findByIdForUser: async () => createRecord() }),
    {
      now: () => now,
      transactionCreator: {
        createTransactionFromInbox: async (_input, ownerId, itemId, confirmedAt) => {
          receivedInboxItemId = itemId;
          receivedUserId = ownerId;
          receivedConfirmedAt = confirmedAt;
          return expected;
        },
      },
    },
  );

  const result = await service.confirm(
    inboxId,
    {
      type: "expense",
      condition: "single",
      paymentMethod: "pix",
      name: "Compra",
      amount: 10,
      purchaseDate: "2026-08-10",
      personId: userId,
      categoryId: "00000000-0000-4000-8000-000000000005",
    },
    userId,
  );

  assert.equal(result, expected);
  assert.equal(receivedInboxItemId, inboxId);
  assert.equal(receivedUserId, userId);
  assert.equal(receivedConfirmedAt, now);
});

test("clearing inbox history deletes only the requested owned status", async () => {
  let receivedStatus = "";
  let receivedUserId = "";
  const service = createInboxService(
    createRepository({
      deleteByStatusForUser: async (status, ownerId) => {
        receivedStatus = status;
        receivedUserId = ownerId;
        return 7;
      },
    }),
  );

  assert.deepEqual(await service.clear("processed", userId), {
    status: "processed",
    deletedCount: 7,
  });
  assert.equal(receivedStatus, "processed");
  assert.equal(receivedUserId, userId);
});

test("rule filtering resolves applied rules before inbox pagination", async () => {
  const ruleId = "00000000-0000-4000-8000-000000000010";
  const categoryId = "00000000-0000-4000-8000-000000000011";
  const rule: InboxRuleRecord = {
    id: ruleId,
    userId,
    name: "Uber",
    priority: 1,
    isActive: true,
    matchMode: "all",
    conditions: [{ field: "parsedName", operator: "contains", value: "Uber" }],
    categoryId,
    categoryName: "Transporte",
    categoryType: "expense",
    personId: null,
    personName: null,
    personStatus: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  const candidates = [
    createRecord({ id: "00000000-0000-4000-8000-000000000020", parsedName: "Mercado" }),
    createRecord({ id: "00000000-0000-4000-8000-000000000021", parsedName: "Uber ida" }),
    createRecord({ id: "00000000-0000-4000-8000-000000000022", parsedName: "Uber volta" }),
  ];
  let receivedIds: string[] | undefined;
  const service = createInboxService(
    createRepository({
      listRuleCandidatesForUser: async (ownerId) => {
        assert.equal(ownerId, userId);
        return candidates;
      },
      listForUser: async (_ownerId, query, matchingItemIds) => {
        receivedIds = matchingItemIds;
        const matches = candidates.filter((item) => matchingItemIds?.includes(item.id));
        return {
          items: matches.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
          sourceApps: [],
          notificationDates: [],
          total: matches.length,
          counts: { pending: candidates.length, processed: 0, discarded: 0 },
          pendingAmountItems: [],
          activeCards: [],
          activeAccounts: [],
        };
      },
    }),
    { rulesRepository: { listActiveByUser: async () => [rule] } },
  );

  const result = await service.list({ status: "pending", page: 2, pageSize: 1, ruleId }, userId);

  assert.deepEqual(receivedIds, [candidates[1].id, candidates[2].id]);
  assert.equal(result.total, 2);
  assert.equal(result.totalPages, 2);
  assert.deepEqual(
    result.items.map((item) => item.id),
    [candidates[2].id],
  );
});

test("rule filtering excludes a matching rule when an earlier rule filled its only field", async () => {
  const categoryId = "00000000-0000-4000-8000-000000000011";
  const laterRuleId = "00000000-0000-4000-8000-000000000012";
  const ruleBase: InboxRuleRecord = {
    id: "00000000-0000-4000-8000-000000000010",
    userId,
    name: "Primeira",
    priority: 1,
    isActive: true,
    matchMode: "all",
    conditions: [{ field: "parsedName", operator: "contains", value: "Uber" }],
    categoryId,
    categoryName: "Transporte",
    categoryType: "expense",
    personId: null,
    personName: null,
    personStatus: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  let matchingIds: string[] | undefined;
  const service = createInboxService(
    createRepository({
      listRuleCandidatesForUser: async () => [createRecord({ parsedName: "Uber" })],
      listForUser: async (_ownerId, _query, ids) => {
        matchingIds = ids;
        return {
          items: [],
          sourceApps: [],
          notificationDates: [],
          total: 0,
          counts: { pending: 1, processed: 0, discarded: 0 },
          pendingAmountItems: [],
          activeCards: [],
          activeAccounts: [],
        };
      },
    }),
    {
      rulesRepository: {
        listActiveByUser: async () => [
          ruleBase,
          { ...ruleBase, id: laterRuleId, name: "Segunda", priority: 2 },
        ],
      },
    },
  );

  await service.list({ status: "pending", page: 1, pageSize: 20, ruleId: laterRuleId }, userId);
  assert.deepEqual(matchingIds, []);
});

test("inbox details and snapshots hide internal metadata and expose decimal amounts", async () => {
  const service = createInboxService(
    createRepository({
      findByIdForUser: async (id, owner) => {
        assert.equal(id, inboxId);
        assert.equal(owner, userId);
        return createRecord();
      },
      snapshotForUser: async () => ({
        items: [createRecord({ parsedAmount: null })],
        pendingCount: 1,
      }),
    }),
  );
  const result = await service.get(inboxId, userId);
  assert.equal(result.parsedAmount, 10);
  assert.equal("payloadFingerprint" in result, false);
  assert.equal("userId" in result, false);
  assert.equal((await service.snapshot(userId, 1)).recentItems[0].parsedAmount, null);
});

for (const status of ["pending", "discarded", "processed"] as const)
  test(`removing ${status} inbox items respects state and ownership`, async () => {
    let deleted = 0;
    const service = createInboxService(
      createRepository({
        findByIdForUser: async () => createRecord({ status }),
        deleteForUser: async (id, owner) => {
          assert.equal(id, inboxId);
          assert.equal(owner, userId);
          deleted++;
          return true;
        },
      }),
    );
    if (status === "pending") {
      await assert.rejects(service.remove(inboxId, userId), {
        code: "pending_inbox_item_read_only",
      });
      assert.equal(deleted, 0);
    } else {
      assert.deepEqual(await service.remove(inboxId, userId), { id: inboxId });
      assert.equal(deleted, 1);
    }
  });

test("inbox deletion detects a concurrent removal", async () => {
  const service = createInboxService(
    createRepository({
      findByIdForUser: async () => createRecord({ status: "discarded" }),
      deleteForUser: async () => false,
    }),
  );
  await assert.rejects(service.remove(inboxId, userId), { code: "inbox_item_not_found" });
});

test("discard and restore pass expected state and reject a concurrent transition", async () => {
  const calls: unknown[] = [];
  const repo = createRepository({
    findByIdForUser: async () => createRecord(),
    transitionForUser: async (transition) => {
      calls.push(transition);
      return null;
    },
  });
  const service = createInboxService(repo, { now: () => now });
  await assert.rejects(service.discard(inboxId, userId), { code: "inbox_item_state_conflict" });
  assert.deepEqual(calls, [
    {
      id: inboxId,
      userId,
      expectedStatus: "pending",
      targetStatus: "discarded",
      transactionId: null,
      changedAt: now,
    },
  ]);
  repo.findByIdForUser = async () => createRecord({ status: "discarded" });
  repo.transitionForUser = async (transition) => createRecord({ status: transition.targetStatus });
  assert.equal((await service.restore(inboxId, userId)).status, "pending");
});

for (const operation of ["get", "discard", "remove"] as const)
  test(`missing or unowned inbox item rejects ${operation}`, async () => {
    const service = createInboxService(createRepository());
    await assert.rejects(service[operation](inboxId, userId), { code: "inbox_item_not_found" });
  });

test("processing rejects foreign transactions before changing inbox state", async () => {
  let transitions = 0;
  const service = createInboxService(
    createRepository({
      transitionForUser: async () => {
        transitions++;
        return createRecord();
      },
    }),
  );
  await assert.rejects(service.process(inboxId, "foreign", userId), {
    code: "transaction_not_found",
  });
  assert.equal(transitions, 0);
});

test("ingestion rejects future notification timestamps before persistence", async () => {
  let writes = 0;
  const service = createInboxService(
    createRepository({
      insertOrFind: async () => {
        writes++;
        throw new Error("Unexpected");
      },
    }),
    { now: () => now },
  );
  await assert.rejects(
    service.ingest(
      { ...input(), notificationTimestamp: "2030-01-01T00:00:00Z" },
      { userId, deviceTokenId },
    ),
    { code: "inbox_notification_timestamp_invalid" },
  );
  assert.equal(writes, 0);
});

test("discarding several items validates all of them before changing any", async () => {
  const otherId = "00000000-0000-4000-8000-000000000005";
  const transitioned: string[] = [];
  const records = new Map([
    [inboxId, createRecord()],
    [otherId, createRecord({ id: otherId, status: "processed" })],
  ]);
  const service = createInboxService(
    createRepository({
      findByIdForUser: async (id, ownerId) =>
        ownerId === userId ? (records.get(id) ?? null) : null,
      transitionForUser: async (transition) => {
        transitioned.push(transition.id);
        return createRecord({ id: transition.id, status: transition.targetStatus });
      },
    }),
    { now: () => now },
  );

  await assert.rejects(service.discardMany([inboxId, otherId], userId));
  assert.deepEqual(transitioned, []);

  records.set(otherId, createRecord({ id: otherId }));
  const result = await service.discardMany([inboxId, otherId, inboxId], userId);
  assert.equal(result.discardedCount, 2);
  assert.deepEqual(transitioned, [inboxId, otherId]);
});

test("match statuses rank each capture of a page within its own window", async () => {
  const reads: Array<{ amounts: number[]; from: string; to: string; limit: number }> = [];
  const candidate = (id: string, amount: string, date: string) => ({
    id,
    name: id,
    type: "expense" as const,
    paymentMethod: "pix" as const,
    amount,
    purchaseDate: new Date(`${date}T00:00:00.000Z`),
    isSettled: false,
    settledAmount: null,
    settledDate: null,
    accountName: "Conta corrente",
    cardName: null,
  });
  const service = createInboxService(
    createRepository({
      listPendingByIdsForUser: async (ids, ownerId) => {
        assert.equal(ownerId, userId);
        assert.deepEqual(ids, ["single", "multiple", "none", "no-amount"]);
        return [
          createRecord({
            id: "single",
            parsedAmount: "12.50",
            notificationTimestamp: new Date("2026-08-10T12:00:00.000Z"),
          }),
          createRecord({
            id: "multiple",
            parsedAmount: "30.00",
            notificationTimestamp: new Date("2026-08-20T12:00:00.000Z"),
          }),
          createRecord({
            id: "none",
            parsedAmount: "99.00",
            notificationTimestamp: new Date("2026-08-15T12:00:00.000Z"),
          }),
          createRecord({ id: "no-amount", parsedAmount: null }),
        ];
      },
      listReconciliationCandidatesForUser: async (_ownerId, input) => {
        reads.push(input);
        return [
          candidate("bakery", "-12.50", "2026-08-10"),
          candidate("first", "-30.00", "2026-08-19"),
          candidate("second", "-30.00", "2026-08-21"),
          // Same amount as "single" but too far from its date.
          candidate("old", "-12.50", "2026-07-01"),
        ].filter((record) => input.amounts.includes(Math.abs(Number(record.amount))));
      },
    }),
    { now: () => now },
  );

  const result = await service.listMatchStatuses(
    ["single", "multiple", "none", "no-amount"],
    userId,
  );
  assert.deepEqual(reads, [
    { amounts: [12.5], from: "2026-08-07", to: "2026-08-13", limit: 50 },
    { amounts: [30], from: "2026-08-17", to: "2026-08-23", limit: 50 },
    { amounts: [99], from: "2026-08-12", to: "2026-08-18", limit: 50 },
  ]);
  assert.deepEqual(result.items, [
    { id: "single", status: "single", candidateCount: 1 },
    { id: "multiple", status: "multiple", candidateCount: 2 },
    { id: "none", status: "none", candidateCount: 0 },
  ]);
});

test("processing refuses transactions a capture cannot be, even when they are the user's", async () => {
  let transitions = 0;
  const targets = [
    { origin: "regular" as const, type: "transfer" as const, amount: "300.00" },
    { origin: "accountBalanceAdjustment" as const, type: "expense" as const, amount: "-12.50" },
  ];
  for (const target of targets) {
    const service = createInboxService(
      createRepository({
        findByIdForUser: async () => createRecord(),
        findReconciliationTargetForUser: async () => target,
        transitionForUser: async () => {
          transitions += 1;
          return null;
        },
      }),
      { now: () => now },
    );
    await assert.rejects(service.process(inboxId, "00000000-0000-4000-8000-000000000004", userId), {
      status: 400,
      code: "inbox_transaction_not_reconcilable",
    });
  }
  assert.equal(transitions, 0);
});

function createSuggestedContext(
  overrides: Partial<InboxSuggestedConfirmationContext> = {},
): InboxSuggestedConfirmationContext {
  return {
    pendingItems: [],
    activeCards: [
      {
        id: "00000000-0000-4000-8000-000000000101",
        name: "Nubank",
        logo: null,
        limit: "500.00",
        closingDay: 20,
        closingRuleType: "fixedDay",
        closingOffsetDays: null,
        closingOffsetMode: null,
        closingDayPurchasesNextInvoice: false,
        dueDay: 27,
        usedAmount: "0.00",
        paidInvoicePeriods: [],
      },
    ],
    activeAccounts: [
      {
        id: "00000000-0000-4000-8000-000000000201",
        name: "Itaú",
        logo: null,
      },
    ],
    expenseCategories: [
      { id: "00000000-0000-4000-8000-000000000301", name: "Transporte" },
      { id: "00000000-0000-4000-8000-000000000302", name: "Alimentação" },
    ],
    activePeople: [
      { id: "00000000-0000-4000-8000-000000000401", name: "Admin", role: "admin" },
      { id: "00000000-0000-4000-8000-000000000402", name: "Pessoa B", role: "member" },
    ],
    ...overrides,
  };
}

function createSuggestedRule(overrides: Partial<InboxRuleRecord> = {}): InboxRuleRecord {
  return {
    id: "00000000-0000-4000-8000-000000000501",
    userId,
    name: "Regra Uber",
    priority: 100,
    isActive: true,
    matchMode: "all",
    conditions: [{ field: "parsedName", operator: "contains", value: "uber" }],
    categoryId: "00000000-0000-4000-8000-000000000301",
    categoryName: "Transporte",
    categoryType: "expense",
    personId: null,
    personName: null,
    personStatus: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test("previewSuggestedConfirmations returns ready items with rule metadata and skips unsafe/matched captures", async () => {
  const readyCard = createRecord({
    id: "00000000-0000-4000-8000-000000000601",
    sourceAppName: "Nubank",
    parsedName: "Uber *Trip",
    parsedAmount: "28.90",
    originalText: "Compra aprovada no crédito R$ 28,90",
    notificationTimestamp: new Date("2026-08-10T15:00:00.000Z"),
  });
  const readyAccount = createRecord({
    id: "00000000-0000-4000-8000-000000000602",
    sourceAppName: "Itaú",
    parsedName: "Uber Eats",
    parsedAmount: "45.00",
    originalText: "Pix enviado R$ 45,00",
    notificationTimestamp: new Date("2026-08-11T15:00:00.000Z"),
  });
  const matched = createRecord({
    id: "00000000-0000-4000-8000-000000000603",
    sourceAppName: "Nubank",
    parsedName: "Uber Black",
    parsedAmount: "99.00",
    originalText: "Compra aprovada no crédito R$ 99,00",
    notificationTimestamp: new Date("2026-08-12T15:00:00.000Z"),
  });

  const service = createInboxService(
    createRepository({
      listSuggestedConfirmationContextForUser: async () =>
        createSuggestedContext({ pendingItems: [readyCard, readyAccount, matched] }),
      listReconciliationCandidatesForUser: async (_ownerId, input) =>
        input.amounts.includes(99)
          ? [
              {
                id: "00000000-0000-4000-8000-000000000701",
                name: "Uber Black",
                type: "expense",
                paymentMethod: "credit_card",
                amount: "-99.00",
                purchaseDate: new Date("2026-08-12T00:00:00.000Z"),
                isSettled: null,
                settledAmount: null,
                settledDate: null,
                accountName: null,
                cardName: "Nubank",
              },
            ]
          : [],
    }),
    {
      now: () => now,
      rulesRepository: { listActiveByUser: async () => [createSuggestedRule()] },
    },
  );

  const preview = await service.previewSuggestedConfirmations({}, userId);
  assert.equal(preview.totalPendingEvaluated, 3);
  assert.equal(preview.skippedCount, 1);
  assert.deepEqual(preview.skippedByReason, { existing_match: 1 });
  assert.deepEqual(
    preview.items.map((item) => ({
      id: item.id,
      paymentMethod: item.paymentMethod,
      isSettled: item.isSettled,
      category: item.category?.name ?? null,
      person: item.person.name,
      usedDefaultPerson: item.usedDefaultPerson,
    })),
    [
      {
        id: readyAccount.id,
        paymentMethod: "pix",
        isSettled: true,
        category: "Transporte",
        person: "Admin",
        usedDefaultPerson: true,
      },
      {
        id: readyCard.id,
        paymentMethod: "credit_card",
        isSettled: null,
        category: "Transporte",
        person: "Admin",
        usedDefaultPerson: true,
      },
    ],
  );
});

test("confirmSuggested revalidates items and returns partial success when one item fails", async () => {
  const validItem = createRecord({
    id: "00000000-0000-4000-8000-000000000801",
    sourceAppName: "Nubank",
    parsedName: "Uber *Trip",
    parsedAmount: "30.00",
    originalText: "Compra aprovada no crédito R$ 30,00",
  });
  const limitItem = createRecord({
    id: "00000000-0000-4000-8000-000000000802",
    sourceAppName: "Nubank",
    parsedName: "Uber Airport",
    parsedAmount: "40.00",
    originalText: "Compra aprovada no crédito R$ 40,00",
  });
  const missingId = "00000000-0000-4000-8000-000000000899";

  const createdIds: string[] = [];
  const service = createInboxService(
    createRepository({
      listSuggestedConfirmationContextForUser: async () =>
        createSuggestedContext({ pendingItems: [validItem, limitItem] }),
      listReconciliationCandidatesForUser: async () => [],
    }),
    {
      now: () => now,
      rulesRepository: { listActiveByUser: async () => [createSuggestedRule()] },
      transactionCreator: {
        createTransactionFromInbox: async (_input, _ownerId, itemId) => {
          if (itemId === limitItem.id) {
            throw badRequest("Card limit exceeded", "CARD_LIMIT_EXCEEDED");
          }
          createdIds.push(itemId);
          return { id: "00000000-0000-4000-8000-000000000901" } as TransactionOutput;
        },
      },
    },
  );

  const result = await service.confirmSuggested([validItem.id, limitItem.id, missingId], userId);
  assert.deepEqual(createdIds, [validItem.id]);
  assert.equal(result.confirmedCount, 1);
  assert.equal(result.failedCount, 2);
  assert.deepEqual(result.confirmed, [
    {
      id: validItem.id,
      transactionId: "00000000-0000-4000-8000-000000000901",
      name: "Uber *Trip",
      amount: 30,
    },
  ]);
  assert.deepEqual(result.failed, [
    { id: missingId, reason: "inbox_item_not_pending" },
    { id: limitItem.id, reason: "CARD_LIMIT_EXCEEDED" },
  ]);
});
