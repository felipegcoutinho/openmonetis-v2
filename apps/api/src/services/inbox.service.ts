import { createHash } from "node:crypto";
import {
  assertInboxItemTransition,
  assertInboxItemUnlink,
  type InboxClearableStatus,
  type InboxItemResolution,
  type InboxItemStatus,
  InboxTransitionError,
  isInboxNotificationTimestampAllowed,
  normalizeInboxSingleLine,
  summarizePendingInboxBySource,
} from "@openmonetis/domain/inbox";
import { resolveInboxRules } from "@openmonetis/domain/inbox-rules";
import {
  getReconciliationWindow,
  isInboxReconcilable,
  rankReconciliationCandidates,
} from "@openmonetis/domain/reconciliation";
import type { TransactionOrigin } from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import type {
  CompanionInboxItemInput,
  DiscardInboxItemsOutput,
  InboxItemOutput,
  InboxItemSummaryOutput,
  InboxMatchesOutput,
  InboxMatchStatusOutput,
  InboxPageOutput,
  InboxSnapshotOutput,
  ListInboxItemsQuery,
} from "@openmonetis/validators/inbox";
import type { TransactionInput, TransactionOutput } from "@openmonetis/validators/transactions";
import { ApiError, badRequest, conflict, notFound } from "../utils/errors";
import { availableInboxRuleCandidates, type InboxRulesRepository } from "./inbox-rules.service";

export type InboxItemRecord = {
  id: string;
  userId: string;
  deviceTokenId: string | null;
  sourceApp: string;
  sourceAppName: string | null;
  originalTitle: string | null;
  originalText: string;
  notificationTimestamp: Date;
  parsedName: string | null;
  parsedAmount: string | null;
  clientId: string;
  payloadFingerprint: string;
  status: InboxItemStatus;
  transactionId: string | null;
  resolution: InboxItemResolution | null;
  processedAt: Date | null;
  discardedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type InboxItemDraft = Omit<
  InboxItemRecord,
  | "id"
  | "status"
  | "transactionId"
  | "resolution"
  | "processedAt"
  | "discardedAt"
  | "createdAt"
  | "updatedAt"
>;

export type InboxReconciliationCandidateRecord = {
  id: string;
  name: string;
  type: "income" | "expense" | "transfer";
  paymentMethod: TransactionOutput["paymentMethod"];
  amount: string;
  purchaseDate: Date;
  isSettled: boolean | null;
  settledAmount: string | null;
  settledDate: Date | null;
  /** Interest and fines recorded apart when it was paid. */
  lateChargeAmount?: string;
  accountName: string | null;
  cardName: string | null;
};

export type InboxRepository = {
  insertOrFind(draft: InboxItemDraft): Promise<{
    record: InboxItemRecord;
    duplicate: boolean;
  }>;
  listForUser(
    userId: string,
    query: ListInboxItemsQuery,
    matchingItemIds?: string[],
  ): Promise<{
    items: InboxItemRecord[];
    sourceApps: string[];
    notificationDates: string[];
    total: number;
    counts: Record<InboxItemStatus, number>;
    pendingAmountItems: Array<{ sourceAppName: string | null; amount: string | null }>;
    activeCards: Array<{ id: string; name: string; logo: string | null }>;
    activeAccounts: Array<{ id: string; name: string; logo: string | null }>;
  }>;
  listRuleCandidatesForUser(userId: string, query: ListInboxItemsQuery): Promise<InboxItemRecord[]>;
  snapshotForUser(
    userId: string,
    limit: number,
  ): Promise<{
    items: InboxItemRecord[];
    pendingCount: number;
  }>;
  findByIdForUser(id: string, userId: string): Promise<InboxItemRecord | null>;
  /** The user's transaction as a reconciliation target, or null when it is not theirs. */
  findReconciliationTargetForUser(
    transactionId: string,
    userId: string,
  ): Promise<{ origin: TransactionOrigin; type: TransactionOutput["type"]; amount: string } | null>;
  transitionForUser(input: {
    id: string;
    userId: string;
    expectedStatus: InboxItemStatus;
    targetStatus: InboxItemStatus;
    transactionId?: string | null;
    resolution?: InboxItemResolution;
    changedAt: Date;
  }): Promise<InboxItemRecord | null | "transaction_already_linked">;
  unlinkForUser(input: {
    id: string;
    userId: string;
    changedAt: Date;
  }): Promise<InboxItemRecord | null>;
  listPendingByIdsForUser(ids: string[], userId: string): Promise<InboxItemRecord[]>;
  /** Transactions whose expected or settled amount is one of `amounts`, dated in the window. */
  listReconciliationCandidatesForUser(
    userId: string,
    input: { amounts: number[]; from: string; to: string; limit: number },
  ): Promise<InboxReconciliationCandidateRecord[]>;
  deleteForUser(id: string, userId: string): Promise<boolean>;
  deleteByStatusForUser(status: InboxClearableStatus, userId: string): Promise<number>;
};

const reconciliationCandidateLimit = 50;

type InboxIngestionContext = {
  deviceTokenId: string;
  userId: string;
};

type InboxTransactionCreator = {
  createTransactionFromInbox(
    input: TransactionInput,
    userId: string,
    inboxItemId: string,
    confirmedAt: Date,
  ): Promise<TransactionOutput>;
};

type InboxBatchResult = {
  clientId: string | null;
  serverId: string | null;
  success: boolean;
  error: string | null;
};

export function createInboxService(
  repository: InboxRepository,
  options: {
    now?: () => Date;
    transactionCreator?: InboxTransactionCreator;
    rulesRepository?: Pick<InboxRulesRepository, "listActiveByUser">;
  } = {},
) {
  const now = options.now ?? (() => new Date());

  async function ingest(input: CompanionInboxItemInput, context: InboxIngestionContext) {
    const draft = buildDraft(input, context, now());
    const result = await repository.insertOrFind(draft);

    if (result.record.payloadFingerprint !== draft.payloadFingerprint) {
      throw conflict(
        "The notification identifier was already used with different content",
        "inbox_idempotency_conflict",
      );
    }

    return {
      clientId: input.clientId ?? null,
      id: result.record.id,
      duplicate: result.duplicate,
    };
  }

  return {
    ingest,

    async ingestBatch(inputs: CompanionInboxItemInput[], context: InboxIngestionContext) {
      const seen = new Map<string, string>();
      const results: InboxBatchResult[] = [];

      for (const input of inputs) {
        try {
          const draft = buildDraft(input, context, now());
          const previousFingerprint = seen.get(draft.clientId);
          if (previousFingerprint && previousFingerprint !== draft.payloadFingerprint) {
            throw conflict(
              "The notification identifier is duplicated with different content",
              "inbox_idempotency_conflict",
            );
          }
          seen.set(draft.clientId, draft.payloadFingerprint);

          const result = await repository.insertOrFind(draft);
          if (result.record.payloadFingerprint !== draft.payloadFingerprint) {
            throw conflict(
              "The notification identifier was already used with different content",
              "inbox_idempotency_conflict",
            );
          }

          results.push({
            clientId: input.clientId ?? null,
            serverId: result.record.id,
            success: true,
            error: null,
          });
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;

          results.push({
            clientId: input.clientId ?? null,
            serverId: null,
            success: false,
            error: error.code,
          });
        }
      }

      return results;
    },

    async list(query: ListInboxItemsQuery, userId: string): Promise<InboxPageOutput> {
      let matchingItemIds: string[] | undefined;
      if (query.ruleId) {
        if (!options.rulesRepository) throw new Error("Inbox rules repository is not configured");
        const rules = availableInboxRuleCandidates(
          await options.rulesRepository.listActiveByUser(userId),
        );
        if (rules.some((rule) => rule.id === query.ruleId)) {
          const candidates = await repository.listRuleCandidatesForUser(userId, query);
          matchingItemIds = candidates
            .filter((item) =>
              resolveInboxRules(
                {
                  sourceApp: item.sourceApp,
                  sourceAppName: item.sourceAppName,
                  originalTitle: item.originalTitle,
                  originalText: item.originalText,
                  parsedName: item.parsedName,
                  parsedAmount: item.parsedAmount === null ? null : Number(item.parsedAmount),
                },
                rules,
              ).appliedRules.some((rule) => rule.id === query.ruleId),
            )
            .map((item) => item.id);
        } else {
          matchingItemIds = [];
        }
      }
      const result = await repository.listForUser(userId, query, matchingItemIds);
      const pendingSummary = summarizePendingInboxBySource(
        result.pendingAmountItems.map((item) => ({
          sourceAppName: item.sourceAppName,
          amount: item.amount === null ? null : Number(item.amount),
        })),
        result.activeCards,
        result.activeAccounts,
      );
      return {
        items: result.items.map(toSummaryOutput),
        sourceApps: result.sourceApps,
        notificationDates: result.notificationDates,
        counts: result.counts,
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / query.pageSize)),
        pendingSummary,
      };
    },

    async snapshot(userId: string, limit: number): Promise<InboxSnapshotOutput> {
      const result = await repository.snapshotForUser(userId, limit);
      return {
        pendingCount: result.pendingCount,
        recentItems: result.items.map((item) => ({
          id: item.id,
          sourceAppName: item.sourceAppName,
          parsedName: item.parsedName,
          parsedAmount: item.parsedAmount === null ? null : Number(item.parsedAmount),
          notificationTimestamp: item.notificationTimestamp.toISOString(),
        })),
      };
    },

    async get(id: string, userId: string): Promise<InboxItemOutput> {
      return toOutput(await findItem(id, userId, repository));
    },

    async discard(id: string, userId: string) {
      return transition(id, userId, "discarded");
    },

    async discardMany(ids: readonly string[], userId: string): Promise<DiscardInboxItemsOutput> {
      const uniqueIds = [...new Set(ids)];
      const items = await Promise.all(uniqueIds.map((id) => findItem(id, userId, repository)));
      for (const item of items) assertAllowedTransition(item.status, "discarded");
      for (const id of uniqueIds) await transition(id, userId, "discarded");
      return { discardedCount: uniqueIds.length };
    },

    async restore(id: string, userId: string) {
      return transition(id, userId, "pending");
    },

    /** Links the capture to a transaction the user already registered, without creating one. */
    async process(id: string, transactionId: string, userId: string) {
      const target = await repository.findReconciliationTargetForUser(transactionId, userId);
      if (!target) {
        throw notFound("Transaction not found", "transaction_not_found");
      }
      // Only what listMatches could offer is accepted, whatever the client sends.
      if (!isInboxReconcilable({ ...target, amount: Number(target.amount) })) {
        throw badRequest(
          "The transaction cannot be linked to a capture",
          "inbox_transaction_not_reconcilable",
        );
      }
      return transition(id, userId, "processed", transactionId, "reconciled");
    },

    async unlink(id: string, userId: string) {
      const current = await findItem(id, userId, repository);
      try {
        assertInboxItemUnlink(current.status, current.resolution);
      } catch (error) {
        if (!(error instanceof InboxTransitionError)) throw error;
        throw conflict(error.message, error.code);
      }
      const updated = await repository.unlinkForUser({ id, userId, changedAt: now() });
      if (!updated) {
        throw conflict("The inbox item changed. Reload and try again", "inbox_item_state_conflict");
      }
      return toSummaryOutput(updated);
    },

    async listMatches(id: string, userId: string): Promise<InboxMatchesOutput> {
      const current = await findItem(id, userId, repository);
      assertAllowedTransition(current.status, "processed");
      if (current.parsedAmount === null) return { status: "none", candidates: [] };

      const ranked = await rankCaptureCandidates(current, Number(current.parsedAmount), userId);
      return {
        status: ranked.status,
        candidates: ranked.matches.map(({ candidate, referenceDate, dayDistance }) => ({
          transactionId: candidate.id,
          name: candidate.name,
          type: candidate.type,
          paymentMethod: candidate.paymentMethod,
          amount: Math.abs(candidate.amount),
          purchaseDate: candidate.purchaseDate,
          isSettled: candidate.isSettled,
          settledAmount:
            candidate.settledAmount === null ? null : Math.abs(candidate.settledAmount),
          settledDate: candidate.settledDate,
          accountName: candidate.accountName,
          cardName: candidate.cardName,
          referenceDate,
          dayDistance,
        })),
      };
    },

    /**
     * Tells, for a page of pending captures, whether each one has an existing transaction that
     * may correspond, so the list can show it before the user opens the review.
     */
    async listMatchStatuses(ids: string[], userId: string): Promise<InboxMatchStatusOutput> {
      const items = (await repository.listPendingByIdsForUser(ids, userId)).flatMap((item) =>
        item.parsedAmount === null ? [] : [{ item, amount: Number(item.parsedAmount) }],
      );
      // Each capture reads its own window: a shared read for the page would have to be capped,
      // and a cap silently drops the candidates of some captures.
      return {
        items: await Promise.all(
          items.map(async ({ item, amount }) => {
            const ranked = await rankCaptureCandidates(item, amount, userId);
            return { id: item.id, status: ranked.status, candidateCount: ranked.matches.length };
          }),
        ),
      };
    },

    async confirm(id: string, input: TransactionInput, userId: string) {
      const current = await findItem(id, userId, repository);
      assertAllowedTransition(current.status, "processed");
      if (!options.transactionCreator) {
        throw new Error("Inbox transaction creator is not configured");
      }
      return options.transactionCreator.createTransactionFromInbox(input, userId, id, now());
    },

    async remove(id: string, userId: string) {
      const item = await findItem(id, userId, repository);
      if (item.status === "pending") {
        throw badRequest("Pending inbox items cannot be deleted", "pending_inbox_item_read_only");
      }
      const deleted = await repository.deleteForUser(id, userId);
      if (!deleted) throw notFound("Inbox item not found", "inbox_item_not_found");
      return { id };
    },

    async clear(status: InboxClearableStatus, userId: string) {
      const deletedCount = await repository.deleteByStatusForUser(status, userId);
      return { status, deletedCount };
    },
  };

  /** Existing transactions a capture may be, best first, within the reconciliation window. */
  async function rankCaptureCandidates(item: InboxItemRecord, amount: number, userId: string) {
    const target = toReconciliationTarget(item, amount);
    const window = getReconciliationWindow([target.date]);
    const records = await repository.listReconciliationCandidatesForUser(userId, {
      amounts: [amount],
      from: window.from,
      to: window.to,
      limit: reconciliationCandidateLimit,
    });
    return rankReconciliationCandidates(target, records.map(toReconciliationCandidate));
  }

  async function transition(
    id: string,
    userId: string,
    targetStatus: InboxItemStatus,
    transactionId: string | null = null,
    resolution?: InboxItemResolution,
  ): Promise<InboxItemSummaryOutput> {
    const current = await findItem(id, userId, repository);
    assertAllowedTransition(current.status, targetStatus);

    const updated = await repository.transitionForUser({
      id,
      userId,
      expectedStatus: current.status,
      targetStatus,
      transactionId,
      ...(resolution ? { resolution } : {}),
      changedAt: now(),
    });
    if (updated === "transaction_already_linked") {
      throw conflict(
        "The transaction is already linked to another capture",
        "inbox_transaction_already_linked",
      );
    }
    if (!updated) {
      throw conflict("The inbox item changed. Reload and try again", "inbox_item_state_conflict");
    }
    return toSummaryOutput(updated);
  }
}

function assertAllowedTransition(currentStatus: InboxItemStatus, targetStatus: InboxItemStatus) {
  try {
    assertInboxItemTransition(currentStatus, targetStatus);
  } catch (error) {
    if (!(error instanceof InboxTransitionError)) throw error;
    throw conflict(error.message, error.code);
  }
}

function buildDraft(
  input: CompanionInboxItemInput,
  context: InboxIngestionContext,
  now: Date,
): InboxItemDraft {
  const notificationTimestamp = parseCompanionNotificationTimestamp(input);
  if (!isInboxNotificationTimestampAllowed(notificationTimestamp, now)) {
    throw badRequest(
      "Notification timestamp is outside the accepted range",
      "inbox_notification_timestamp_invalid",
    );
  }

  const normalized = {
    sourceApp: input.sourceApp.trim(),
    sourceAppName: input.sourceAppName ? normalizeInboxSingleLine(input.sourceAppName) : null,
    originalTitle: input.originalTitle ? normalizeInboxSingleLine(input.originalTitle) : null,
    originalText: normalizeInboxSingleLine(input.originalText),
    notificationTimestamp: notificationTimestamp.toISOString(),
    parsedName: input.parsedName ? normalizeInboxSingleLine(input.parsedName) : null,
    parsedAmount: input.parsedAmount ?? null,
  };
  const payloadFingerprint = createHash("sha256")
    .update(JSON.stringify(normalized), "utf8")
    .digest("hex");

  return {
    userId: context.userId,
    deviceTokenId: context.deviceTokenId,
    sourceApp: normalized.sourceApp,
    sourceAppName: normalized.sourceAppName,
    originalTitle: normalized.originalTitle,
    originalText: normalized.originalText,
    notificationTimestamp,
    parsedName: normalized.parsedName,
    parsedAmount: normalized.parsedAmount === null ? null : normalized.parsedAmount.toFixed(2),
    clientId: input.clientId ?? `legacy_${payloadFingerprint}`,
    payloadFingerprint,
  };
}

function parseCompanionNotificationTimestamp(input: CompanionInboxItemInput) {
  if (input.timestampFormatVersion === 2) {
    return new Date(input.notificationTimestamp);
  }

  // Companion <= 1.5.2 formatted the device's local wall clock and appended a literal `Z`,
  // incorrectly labelling Brazil time as UTC. Preserve compatibility until legacy clients retire.
  return new Date(input.notificationTimestamp.replace(/Z$/i, "-03:00"));
}

async function findItem(id: string, userId: string, repository: InboxRepository) {
  const item = await repository.findByIdForUser(id, userId);
  if (!item) throw notFound("Inbox item not found", "inbox_item_not_found");
  return item;
}

function toOutput(record: InboxItemRecord): InboxItemOutput {
  return {
    ...toSummaryOutput(record),
    sourceApp: record.sourceApp,
    originalTitle: record.originalTitle,
    originalText: record.originalText,
  };
}

function toSummaryOutput(record: InboxItemRecord): InboxItemSummaryOutput {
  return {
    id: record.id,
    sourceAppName: record.sourceAppName,
    originalText: record.originalText,
    notificationTimestamp: record.notificationTimestamp.toISOString(),
    parsedName: record.parsedName,
    parsedAmount: record.parsedAmount === null ? null : Number(record.parsedAmount),
    status: record.status,
    transactionId: record.transactionId,
    resolution: record.resolution,
    processedAt: record.processedAt?.toISOString() ?? null,
    discardedAt: record.discardedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toDateString(value: Date) {
  return value.toISOString().slice(0, 10);
}

export type InboxService = ReturnType<typeof createInboxService>;

function toReconciliationTarget(item: InboxItemRecord, amount: number) {
  return {
    amount,
    date: getCurrentDateInBrazil(item.notificationTimestamp),
    description: item.parsedName,
  };
}

function toReconciliationCandidate(record: InboxReconciliationCandidateRecord) {
  return {
    ...record,
    amount: Number(record.amount),
    purchaseDate: toDateString(record.purchaseDate),
    isSettled: record.isSettled === true,
    settledAmount: record.settledAmount === null ? null : Number(record.settledAmount),
    settledDate: record.settledDate ? toDateString(record.settledDate) : null,
    lateChargeAmount: Number(record.lateChargeAmount ?? 0),
  };
}
