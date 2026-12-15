import {
  cards,
  categories,
  db,
  financialAccounts,
  inboxItems,
  invoices,
  people,
  transactions,
} from "@openmonetis/db";
import type { InboxItemStatus } from "@openmonetis/domain/inbox";
import { inboxReconcilableOrigins } from "@openmonetis/domain/reconciliation";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { InboxRepository } from "../services/inbox.service";
import { effectiveTransactionAmountSql, lateChargeAmountSql } from "./settlements.repository";

export const inboxRepository: InboxRepository = {
  async insertOrFind(draft) {
    const [inserted] = await db
      .insert(inboxItems)
      .values(draft)
      .onConflictDoNothing({ target: [inboxItems.userId, inboxItems.clientId] })
      .returning();
    if (inserted) return { record: inserted, duplicate: false };

    const [existingRecord] = await db
      .select()
      .from(inboxItems)
      .where(and(eq(inboxItems.userId, draft.userId), eq(inboxItems.clientId, draft.clientId)))
      .limit(1);
    const existing = existingRecord as typeof inboxItems.$inferSelect;
    return { record: existing, duplicate: true };
  },

  async listForUser(userId, query, matchingItemIds) {
    return db.transaction(
      async (transaction) => {
        const statusWhere = and(eq(inboxItems.userId, userId), eq(inboxItems.status, query.status));
        const sourceFilteredWhere = and(
          statusWhere,
          query.sourceAppName ? eq(inboxItems.sourceAppName, query.sourceAppName) : undefined,
        );
        const notificationDate = sql<string>`((${inboxItems.notificationTimestamp} AT TIME ZONE 'America/Sao_Paulo')::date)::text`;
        const filteredWhere = and(
          sourceFilteredWhere,
          query.notificationDate ? eq(notificationDate, query.notificationDate) : undefined,
          matchingItemIds ? inArray(inboxItems.id, matchingItemIds) : undefined,
        );
        const items = await transaction
          .select()
          .from(inboxItems)
          .where(filteredWhere)
          .orderBy(
            desc(inboxItems.notificationTimestamp),
            desc(inboxItems.createdAt),
            desc(inboxItems.id),
          )
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize);
        const totalRows = await transaction
          .select({ value: count() })
          .from(inboxItems)
          .where(filteredWhere);
        const countRows = await transaction
          .select({ status: inboxItems.status, value: count() })
          .from(inboxItems)
          .where(eq(inboxItems.userId, userId))
          .groupBy(inboxItems.status);
        const sourceRows = await transaction
          .selectDistinct({ name: inboxItems.sourceAppName })
          .from(inboxItems)
          .where(and(statusWhere, isNotNull(inboxItems.sourceAppName)))
          .orderBy(asc(inboxItems.sourceAppName));
        const notificationDateRows = await transaction
          .selectDistinct({ date: notificationDate })
          .from(inboxItems)
          .where(sourceFilteredWhere)
          .orderBy(desc(notificationDate));
        const pendingAmountItems = await transaction
          .select({
            sourceAppName: inboxItems.sourceAppName,
            amount: inboxItems.parsedAmount,
          })
          .from(inboxItems)
          .where(and(eq(inboxItems.userId, userId), eq(inboxItems.status, "pending")));
        const activeCards = await transaction
          .select({ id: cards.id, name: cards.name, logo: cards.logo })
          .from(cards)
          .where(and(eq(cards.userId, userId), eq(cards.status, "active")))
          .orderBy(asc(cards.name));
        const activeAccounts = await transaction
          .select({
            id: financialAccounts.id,
            name: financialAccounts.name,
            logo: financialAccounts.logo,
          })
          .from(financialAccounts)
          .where(and(eq(financialAccounts.userId, userId), eq(financialAccounts.isArchived, false)))
          .orderBy(asc(financialAccounts.name));
        const counts: Record<InboxItemStatus, number> = {
          pending: 0,
          processed: 0,
          discarded: 0,
        };
        for (const row of countRows) counts[row.status] = Number(row.value);
        return {
          items,
          sourceApps: sourceRows.map((row) => row.name as string),
          notificationDates: notificationDateRows.map((row) => row.date),
          total: Number(totalRows[0].value),
          counts,
          pendingAmountItems,
          activeCards,
          activeAccounts,
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  },

  async listRuleCandidatesForUser(userId, query) {
    const notificationDate = sql<string>`((${inboxItems.notificationTimestamp} AT TIME ZONE 'America/Sao_Paulo')::date)::text`;
    return db
      .select()
      .from(inboxItems)
      .where(
        and(
          eq(inboxItems.userId, userId),
          eq(inboxItems.status, query.status),
          query.sourceAppName ? eq(inboxItems.sourceAppName, query.sourceAppName) : undefined,
          query.notificationDate ? eq(notificationDate, query.notificationDate) : undefined,
        ),
      );
  },

  async snapshotForUser(userId, limit) {
    return db.transaction(
      async (transaction) => {
        const where = and(eq(inboxItems.userId, userId), eq(inboxItems.status, "pending"));
        const items = await transaction
          .select()
          .from(inboxItems)
          .where(where)
          .orderBy(
            desc(inboxItems.notificationTimestamp),
            desc(inboxItems.createdAt),
            desc(inboxItems.id),
          )
          .limit(limit);
        const totalRows = await transaction
          .select({ value: count() })
          .from(inboxItems)
          .where(where);
        return { items, pendingCount: Number(totalRows[0].value) };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  },

  async findByIdForUser(id, userId) {
    const [item] = await db
      .select()
      .from(inboxItems)
      .where(and(eq(inboxItems.id, id), eq(inboxItems.userId, userId)))
      .limit(1);
    return item ?? null;
  },

  async findReconciliationTargetForUser(transactionId, userId) {
    const [record] = await db
      .select({ origin: transactions.origin, type: transactions.type, amount: transactions.amount })
      .from(transactions)
      .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
      .limit(1);
    return record ?? null;
  },

  async transitionForUser(input) {
    const processed = input.targetStatus === "processed";
    const discarded = input.targetStatus === "discarded";
    try {
      const [updated] = await db
        .update(inboxItems)
        .set({
          status: input.targetStatus,
          transactionId: processed ? (input.transactionId ?? null) : null,
          resolution: processed ? (input.resolution ?? "created") : null,
          processedAt: processed ? input.changedAt : null,
          discardedAt: discarded ? input.changedAt : null,
          updatedAt: input.changedAt,
        })
        .where(
          and(
            eq(inboxItems.id, input.id),
            eq(inboxItems.userId, input.userId),
            eq(inboxItems.status, input.expectedStatus),
          ),
        )
        .returning();
      return updated ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) return "transaction_already_linked";
      throw error;
    }
  },

  async unlinkForUser(input) {
    const [updated] = await db
      .update(inboxItems)
      .set({
        status: "pending",
        transactionId: null,
        resolution: null,
        processedAt: null,
        updatedAt: input.changedAt,
      })
      .where(
        and(
          eq(inboxItems.id, input.id),
          eq(inboxItems.userId, input.userId),
          eq(inboxItems.status, "processed"),
          eq(inboxItems.resolution, "reconciled"),
        ),
      )
      .returning();
    return updated ?? null;
  },

  async listPendingByIdsForUser(ids, userId) {
    if (!ids.length) return [];
    return db
      .select()
      .from(inboxItems)
      .where(
        and(
          eq(inboxItems.userId, userId),
          inArray(inboxItems.id, ids),
          eq(inboxItems.status, "pending"),
        ),
      );
  },

  async listReconciliationCandidatesForUser(userId, input) {
    const amounts = [...new Set(input.amounts.map((amount) => amount.toFixed(2)))];
    const from = dateOnly(input.from);
    const to = dateOnly(input.to);
    const rows = await db
      .select({
        id: transactions.id,
        name: transactions.name,
        type: transactions.type,
        paymentMethod: transactions.paymentMethod,
        amount: transactions.amount,
        purchaseDate: transactions.purchaseDate,
        isSettled: transactions.isSettled,
        settledAmount: transactions.settledAmount,
        settledDate: transactions.settledDate,
        lateChargeAmount: lateChargeAmountSql.as("late_charge_amount"),
        accountName: financialAccounts.name,
        cardName: cards.name,
      })
      .from(transactions)
      .leftJoin(
        financialAccounts,
        and(eq(financialAccounts.id, transactions.accountId), eq(financialAccounts.userId, userId)),
      )
      .leftJoin(cards, and(eq(cards.id, transactions.cardId), eq(cards.userId, userId)))
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.origin, [...inboxReconcilableOrigins]),
          // A transfer between the user's own accounts is one movement: offer its outgoing leg.
          or(ne(transactions.type, "transfer"), sql`${transactions.amount} < 0`),
          // The domain ranks by expected and effective values; fetch any of them in the window.
          or(
            inArray(sql`abs(${transactions.amount})`, amounts),
            inArray(sql`abs(${transactions.settledAmount})`, amounts),
            // A bill paid with interest recorded apart is debited by the bank as one total.
            and(
              eq(transactions.isSettled, true),
              inArray(
                sql`abs(coalesce(${transactions.settledAmount}, ${transactions.amount})) + ${lateChargeAmountSql}`,
                amounts,
              ),
            ),
          ),
          or(
            between(transactions.purchaseDate, from, to),
            between(transactions.settledDate, from, to),
          ),
          notExists(
            db
              .select({ id: inboxItems.id })
              .from(inboxItems)
              .where(
                and(eq(inboxItems.userId, userId), eq(inboxItems.transactionId, transactions.id)),
              ),
          ),
        ),
      )
      .orderBy(desc(transactions.purchaseDate), desc(transactions.createdAt))
      .limit(input.limit);
    return rows;
  },

  async deleteForUser(id, userId) {
    const [deleted] = await db
      .delete(inboxItems)
      .where(
        and(
          eq(inboxItems.id, id),
          eq(inboxItems.userId, userId),
          sql`${inboxItems.status} <> 'pending'`,
        ),
      )
      .returning({ id: inboxItems.id });
    return Boolean(deleted);
  },

  async deleteByStatusForUser(status, userId) {
    const deleted = await db
      .delete(inboxItems)
      .where(and(eq(inboxItems.userId, userId), eq(inboxItems.status, status)))
      .returning({ id: inboxItems.id });
    return deleted.length;
  },

  async listSuggestedConfirmationContextForUser(userId, filters) {
    return db.transaction(
      async (transaction) => {
        const notificationDate = sql<string>`((${inboxItems.notificationTimestamp} AT TIME ZONE 'America/Sao_Paulo')::date)::text`;
        const pendingItems = await transaction
          .select()
          .from(inboxItems)
          .where(
            and(
              eq(inboxItems.userId, userId),
              eq(inboxItems.status, "pending"),
              filters?.sourceAppName
                ? eq(inboxItems.sourceAppName, filters.sourceAppName)
                : undefined,
              filters?.notificationDate
                ? eq(notificationDate, filters.notificationDate)
                : undefined,
            ),
          )
          .orderBy(
            asc(inboxItems.notificationTimestamp),
            asc(inboxItems.createdAt),
            asc(inboxItems.id),
          );

        const rawCards = await transaction
          .select({
            id: cards.id,
            name: cards.name,
            logo: cards.logo,
            limit: cards.limit,
            closingDay: cards.closingDay,
            closingRuleType: cards.closingRuleType,
            closingOffsetDays: cards.closingOffsetDays,
            closingOffsetMode: cards.closingOffsetMode,
            closingDayPurchasesNextInvoice: cards.closingDayPurchasesNextInvoice,
            dueDay: cards.dueDay,
          })
          .from(cards)
          .where(and(eq(cards.userId, userId), eq(cards.status, "active")))
          .orderBy(asc(cards.name));

        const cardIds = rawCards.map((card) => card.id);
        const cardUsageById = new Map<string, string>();
        const paidPeriodsByCardId = new Map<string, string[]>();

        if (cardIds.length > 0) {
          const usageRows = await transaction
            .select({
              cardId: transactions.cardId,
              total: sql<string>`greatest(-coalesce(sum(${effectiveTransactionAmountSql}), 0), 0)`,
            })
            .from(transactions)
            .leftJoin(
              invoices,
              and(
                eq(invoices.userId, userId),
                eq(invoices.cardId, transactions.cardId),
                eq(invoices.period, transactions.period),
              ),
            )
            .where(
              and(
                eq(transactions.userId, userId),
                inArray(transactions.cardId, cardIds),
                or(isNull(invoices.paymentStatus), eq(invoices.paymentStatus, "pending")),
              ),
            )
            .groupBy(transactions.cardId);

          for (const row of usageRows) {
            if (row.cardId) cardUsageById.set(row.cardId, row.total);
          }

          const paidInvoiceRows = await transaction
            .select({ cardId: invoices.cardId, period: invoices.period })
            .from(invoices)
            .where(
              and(
                eq(invoices.userId, userId),
                inArray(invoices.cardId, cardIds),
                eq(invoices.paymentStatus, "paid"),
              ),
            );

          for (const row of paidInvoiceRows) {
            const list = paidPeriodsByCardId.get(row.cardId) ?? [];
            list.push(row.period);
            paidPeriodsByCardId.set(row.cardId, list);
          }
        }

        const activeAccounts = await transaction
          .select({
            id: financialAccounts.id,
            name: financialAccounts.name,
            logo: financialAccounts.logo,
          })
          .from(financialAccounts)
          .where(and(eq(financialAccounts.userId, userId), eq(financialAccounts.isArchived, false)))
          .orderBy(asc(financialAccounts.name));

        const expenseCategories = await transaction
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(and(eq(categories.userId, userId), eq(categories.type, "expense")))
          .orderBy(asc(categories.name));

        const activePeople = await transaction
          .select({ id: people.id, name: people.name, role: people.role })
          .from(people)
          .where(and(eq(people.userId, userId), eq(people.status, "active")))
          .orderBy(asc(people.name));

        return {
          pendingItems,
          activeCards: rawCards.map((card) => ({
            ...card,
            usedAmount: cardUsageById.get(card.id) ?? "0",
            paidInvoicePeriods: paidPeriodsByCardId.get(card.id) ?? [],
          })),
          activeAccounts,
          expenseCategories,
          activePeople,
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  },
};

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function isUniqueViolation(error: unknown) {
  const cause = error as { code?: string; cause?: { code?: string } } | null;
  return cause?.code === "23505" || cause?.cause?.code === "23505";
}
