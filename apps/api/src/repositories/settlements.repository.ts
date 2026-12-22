import {
  categories,
  db,
  dueDateRuleVersions,
  financialAccounts,
  recurringTransactionOccurrences as occurrences,
  people,
  recurringTransactionRuleTags,
  recurringTransactionSplits,
  recurringTransactionRules as rules,
  settlementEvents,
  transactionSplits,
  transactions,
  transactionTags,
} from "@openmonetis/db";
import { resolveDueDate } from "@openmonetis/domain/due-date-rules";
import { getRecurringDueDate } from "@openmonetis/domain/recurring-expenses";
import { isActiveRecurringOccurrence } from "@openmonetis/domain/recurring-transactions";
import {
  type LateChargeSource,
  type OccurrenceOverride,
  planLateCharge,
  planSettlement,
  SettlementError,
} from "@openmonetis/domain/settlements";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { synchronizePendingExternalExpensesForTransactions } from "./external-expenses.repository";
import { lockRecurringVersionsForUser } from "./recurring-transactions.repository";

export const effectiveTransactionAmountSql = sql<string>`case when ${transactions.isSettled} then coalesce(${transactions.settledAmount}, ${transactions.amount}) else ${transactions.amount} end`;
/** Interest and fines paid with a transaction and recorded as their own expense. */
// The outer columns are qualified by hand: Drizzle drops the table name in single-table selects,
// which would make them resolve to the subquery's own rows.
export const lateChargeAmountSql = sql<string>`coalesce((select sum(abs(late_charge.amount)) from transactions late_charge where late_charge.late_charge_source_transaction_id = "transactions"."id" and late_charge.user_id = "transactions"."user_id"), 0)`;
export const effectiveSplitAmountSql = sql<string>`coalesce(${transactionSplits.settledAmount}, ${transactionSplits.amount})`;
export const recurringOccurrenceOverridesSql = sql<
  Record<string, OccurrenceOverride>
>`coalesce((select jsonb_object_agg(to_char(o.purchase_date, 'YYYY-MM-DD'), jsonb_build_object('isSettled', o.is_settled, 'frozenDueDate', to_char(o.frozen_due_date, 'YYYY-MM-DD'), 'dueDateAdjustment', o.due_date_adjustment, 'dueDateRuleExcluded', o.due_date_rule_excluded, 'amount', o.settled_amount, 'settledDate', to_char(o.settled_date, 'YYYY-MM-DD'), 'accountId', o.account_id, 'allocations', o.settled_allocations, 'lateChargeAmount', (select sum(abs(late_charge.amount)) from transactions late_charge where late_charge.late_charge_source_occurrence_id = o.id and late_charge.user_id = o.user_id))) from recurring_transaction_occurrences o where o.user_id = ${rules.userId} and o.recurring_series_id = ${rules.seriesId}), '{}'::jsonb)`.as(
  "occurrence_overrides",
);

// Resolve account metadata for each confirmed occurrence: its settlement account may differ
// from the series account. Correlation keeps both occurrences and accounts scoped to the owner.
export const recurringOccurrenceAccountExclusionsSql = sql<Record<string, boolean>>`coalesce((
  select jsonb_object_agg(to_char(o.purchase_date, 'YYYY-MM-DD'), a.exclude_from_balance)
  from recurring_transaction_occurrences o
  inner join financial_accounts a on a.id = o.account_id and a.user_id = o.user_id
  where o.user_id = ${rules.userId}
    and o.recurring_series_id = ${rules.seriesId}
    and o.is_settled = true
), '{}'::jsonb)`.as("occurrence_account_exclusions");

/** Interest and fines paid together with a bill, recorded as their own expense. */
export type LateChargeInput = { amount: number; categoryId: string };

export async function settlePersistedTransactions(input: {
  ids: string[];
  userId: string;
  isSettled: boolean;
  date: Date;
  amount?: number;
  accountId?: string;
  lateCharge?: LateChargeInput;
}) {
  return db.transaction(async (tx) => {
    const dueDateVersions = await tx
      .select()
      .from(dueDateRuleVersions)
      .where(eq(dueDateRuleVersions.userId, input.userId));
    const rows = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, input.userId), inArray(transactions.id, input.ids)))
      .orderBy(asc(transactions.id))
      .for("update");
    if (rows.length !== new Set(input.ids).size) return [];
    if (input.amount !== undefined && rows.length !== 1)
      throw new SettlementError("SETTLEMENT_AMOUNT_REQUIRES_SINGLE");
    if (input.lateCharge && (!input.isSettled || rows.length !== 1))
      throw new SettlementError("LATE_CHARGE_REQUIRES_SINGLE");
    if (rows.some((row) => row.cardId || row.type === "transfer" || row.origin !== "regular"))
      throw new SettlementError("SETTLEMENT_UNSUPPORTED");
    if (input.accountId) {
      const [account] = await tx
        .select({ id: financialAccounts.id })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.userId, input.userId),
            eq(financialAccounts.id, input.accountId),
            eq(financialAccounts.isArchived, false),
          ),
        );
      if (!account) throw new SettlementError("SETTLEMENT_ACCOUNT_NOT_FOUND");
    }
    for (const row of rows) {
      if (!input.isSettled && row.isSettled !== true) continue;
      if (input.isSettled && row.isSettled === true)
        throw new SettlementError("SETTLEMENT_ALREADY_CONFIRMED");
      const [lastConfirm] = !input.isSettled
        ? await tx
            .select({ snapshot: settlementEvents.snapshot })
            .from(settlementEvents)
            .where(
              and(
                eq(settlementEvents.userId, input.userId),
                eq(settlementEvents.transactionId, row.id),
                eq(settlementEvents.action, "confirm"),
              ),
            )
            .orderBy(desc(settlementEvents.createdAt))
            .limit(1)
        : [];
      const originalAccount = (
        lastConfirm?.snapshot as { before?: { accountId?: string | null } } | undefined
      )?.before?.accountId;
      const shares = await tx
        .select({
          id: transactionSplits.id,
          personId: transactionSplits.personId,
          amount: transactionSplits.amount,
          role: people.role,
        })
        .from(transactionSplits)
        .innerJoin(
          people,
          and(eq(transactionSplits.personId, people.id), eq(people.userId, input.userId)),
        )
        .where(
          and(
            eq(transactionSplits.transactionId, row.id),
            eq(transactionSplits.userId, input.userId),
          ),
        );
      const owner = await tx
        .select({ role: people.role })
        .from(people)
        .where(and(eq(people.id, row.personId), eq(people.userId, input.userId)));
      const plan = input.isSettled
        ? planSettlement({
            expectedAmount: row.amount,
            amount: input.amount,
            date: date(input.date),
            today: getCurrentDateInBrazil(),
            allocations: shares.length
              ? shares
              : [{ personId: row.personId, amount: row.amount, role: owner[0]?.role }],
          })
        : null;
      await tx.insert(settlementEvents).values({
        userId: input.userId,
        transactionId: row.id,
        action: input.isSettled ? "confirm" : "undo",
        snapshot: {
          target: {
            id: row.id,
            name: row.name,
            type: row.type,
            purchaseDate: date(row.purchaseDate),
          },
          before: { amount: row.settledAmount, date: row.settledDate, accountId: row.accountId },
          after: plan,
          expectedAmount: row.amount,
          lateCharge: input.lateCharge ?? null,
        },
      });
      const resolution = input.isSettled
        ? resolveDueDate(
            {
              dueDate: row.dueDate ? date(row.dueDate) : null,
              type: row.type,
              origin: row.origin,
              paymentMethod: row.paymentMethod,
              transactionId: row.id,
              excluded: row.dueDateRuleExcluded,
            },
            dueDateVersions,
          )
        : null;
      await tx
        .update(transactions)
        .set({
          frozenDueDate: resolution?.dueDate
            ? new Date(`${resolution.dueDate}T00:00:00.000Z`)
            : null,
          dueDateAdjustment: resolution?.dueDateAdjustment ?? null,
          isSettled: input.isSettled,
          settledAmount: plan?.amount ?? null,
          settledDate: plan ? input.date : null,
          ...(input.isSettled
            ? input.accountId
              ? { accountId: input.accountId }
              : {}
            : originalAccount !== undefined
              ? { accountId: originalAccount }
              : {}),
          boletoPaymentDate: input.isSettled && row.paymentMethod === "boleto" ? input.date : null,
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, row.id), eq(transactions.userId, input.userId)));
      if (input.isSettled && input.lateCharge) {
        const tagIds = await tx
          .select({ tagId: transactionTags.tagId })
          .from(transactionTags)
          .where(
            and(
              eq(transactionTags.transactionId, row.id),
              eq(transactionTags.userId, input.userId),
            ),
          );
        await insertLateCharge(tx, {
          userId: input.userId,
          source: { ...row, name: row.name },
          charge: input.lateCharge,
          date: input.date,
          accountId: input.accountId ?? row.accountId,
          tagIds: tagIds.map((tag) => tag.tagId),
          link: { lateChargeSourceTransactionId: row.id },
        });
      }
      if (!input.isSettled)
        await tx
          .delete(transactions)
          .where(
            and(
              eq(transactions.userId, input.userId),
              eq(transactions.lateChargeSourceTransactionId, row.id),
            ),
          );
      for (const share of shares)
        await tx
          .update(transactionSplits)
          .set({
            settledAmount:
              plan?.allocations.find((allocation) => allocation.personId === share.personId)
                ?.amount ?? null,
          })
          .where(
            and(eq(transactionSplits.id, share.id), eq(transactionSplits.userId, input.userId)),
          );
    }
    await synchronizePendingExternalExpensesForTransactions(
      tx,
      input.userId,
      rows.map((row) => row.id),
      new Set(),
    );
    return rows.map(({ id }) => ({ id }));
  });
}

export async function settleRecurringTransaction(input: {
  id: string;
  purchaseDate: Date;
  userId: string;
  isSettled: boolean;
  date: Date;
  amount?: number;
  accountId?: string;
  lateCharge?: LateChargeInput;
  /**
   * Required to confirm a transfer occurrence: locks the source account and fails when it cannot
   * cover the amount, inside the same database transaction.
   */
  assertTransferBalance?: (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    sourceAccountId: string,
    amount: number,
  ) => Promise<void>;
}) {
  return db.transaction(async (tx) => {
    const versions = await lockRecurringVersionsForUser(tx, input.id, input.userId);
    const rule = versions.find((row) => row.id === input.id);
    if (
      !rule ||
      !isActiveRecurringOccurrence(
        {
          ...rule,
          dueDate: rule.dueDate ? date(rule.dueDate) : null,
          startDate: date(rule.startDate),
          endDate: rule.endDate ? date(rule.endDate) : null,
          recurrenceEndDate: rule.recurrenceEndDate ? date(rule.recurrenceEndDate) : null,
          anchorDate: date(rule.anchorDate),
        },
        date(input.purchaseDate),
      )
    )
      return null;
    if (rule.paymentMethod === "credit_card") throw new SettlementError("SETTLEMENT_UNSUPPORTED");
    if (input.lateCharge && !input.isSettled)
      throw new SettlementError("LATE_CHARGE_REQUIRES_SINGLE");
    // A transfer moves exactly its amount between its own two accounts.
    if (
      rule.type === "transfer" &&
      (input.accountId ||
        (input.amount !== undefined && Math.abs(input.amount) !== Math.abs(Number(rule.amount))))
    )
      throw new SettlementError("SETTLEMENT_UNSUPPORTED");
    if (input.accountId) {
      const [account] = await tx
        .select({ id: financialAccounts.id })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.userId, input.userId),
            eq(financialAccounts.id, input.accountId),
            eq(financialAccounts.isArchived, false),
          ),
        );
      if (!account) throw new SettlementError("SETTLEMENT_ACCOUNT_NOT_FOUND");
    }
    const [previous] = await tx
      .select()
      .from(occurrences)
      .where(
        and(
          eq(occurrences.userId, input.userId),
          eq(occurrences.recurringSeriesId, rule.seriesId),
          eq(occurrences.purchaseDate, input.purchaseDate),
        ),
      );
    if (input.isSettled && previous?.isSettled)
      throw new SettlementError("SETTLEMENT_ALREADY_CONFIRMED");
    if (input.isSettled && rule.type === "transfer") {
      if (!rule.sourceAccountId || !input.assertTransferBalance)
        throw new SettlementError("SETTLEMENT_UNSUPPORTED");
      await input.assertTransferBalance(tx, rule.sourceAccountId, Math.abs(Number(rule.amount)));
    }
    if (!input.isSettled && (previous?.isSettled ?? rule.isSettled) !== true)
      return { recurringRuleId: rule.id };
    const shares = await tx
      .select({
        personId: recurringTransactionSplits.personId,
        amount: recurringTransactionSplits.amount,
        role: people.role,
      })
      .from(recurringTransactionSplits)
      .innerJoin(
        people,
        and(eq(recurringTransactionSplits.personId, people.id), eq(people.userId, input.userId)),
      )
      .where(
        and(
          eq(recurringTransactionSplits.recurringRuleId, rule.id),
          eq(recurringTransactionSplits.userId, input.userId),
        ),
      );
    const [owner] = await tx
      .select({ role: people.role })
      .from(people)
      .where(and(eq(people.id, rule.personId), eq(people.userId, input.userId)));
    const plan = input.isSettled
      ? planSettlement({
          expectedAmount: rule.amount,
          amount: input.amount,
          date: date(input.date),
          today: getCurrentDateInBrazil(),
          allocations: shares.length
            ? shares
            : [{ personId: rule.personId, amount: rule.amount, role: owner?.role }],
        })
      : null;
    await tx.insert(settlementEvents).values({
      userId: input.userId,
      recurringSeriesId: rule.seriesId,
      occurrenceDate: input.purchaseDate,
      action: input.isSettled ? "confirm" : "undo",
      snapshot: {
        target: {
          seriesId: rule.seriesId,
          ruleId: rule.id,
          name: rule.name,
          type: rule.type,
          purchaseDate: date(input.purchaseDate),
        },
        before: previous ?? null,
        after: plan,
        expectedAmount: rule.amount,
        lateCharge: input.lateCharge ?? null,
      },
    });
    const dueDateVersions = await tx
      .select()
      .from(dueDateRuleVersions)
      .where(eq(dueDateRuleVersions.userId, input.userId));
    const originalDueDate = getRecurringDueDate(
      rule.dueDate ? date(rule.dueDate) : null,
      date(input.purchaseDate),
    );
    const resolution = input.isSettled
      ? resolveDueDate(
          {
            dueDate: originalDueDate,
            type: rule.type,
            paymentMethod: rule.paymentMethod,
            seriesId: rule.seriesId,
            excluded: previous?.dueDateRuleExcluded ?? rule.dueDateRuleExcluded,
          },
          dueDateVersions,
        )
      : null;
    const values = {
      frozenDueDate: resolution?.dueDate ? new Date(`${resolution.dueDate}T00:00:00.000Z`) : null,
      dueDateAdjustment: resolution?.dueDateAdjustment ?? null,
      userId: input.userId,
      recurringRuleId: rule.id,
      recurringSeriesId: rule.seriesId,
      purchaseDate: input.purchaseDate,
      isSettled: input.isSettled,
      settledDate: plan ? input.date : null,
      settledAmount: plan?.amount ?? null,
      settledAllocations: plan?.allocations ?? null,
      accountId:
        input.isSettled && rule.type !== "transfer"
          ? (input.accountId ?? previous?.accountId ?? rule.accountId)
          : null,
      boletoPaymentDate: input.isSettled && rule.paymentMethod === "boleto" ? input.date : null,
    };
    if (!input.isSettled && previous)
      await tx
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, input.userId),
            eq(transactions.lateChargeSourceOccurrenceId, previous.id),
          ),
        );
    const [result] = await tx
      .insert(occurrences)
      .values(values)
      .onConflictDoUpdate({
        target: [occurrences.recurringSeriesId, occurrences.purchaseDate],
        set: { ...values, updatedAt: new Date() },
      })
      .returning({ id: occurrences.id, recurringRuleId: occurrences.recurringRuleId });
    if (input.isSettled && input.lateCharge && result) {
      const tagIds = await tx
        .select({ tagId: recurringTransactionRuleTags.tagId })
        .from(recurringTransactionRuleTags)
        .where(
          and(
            eq(recurringTransactionRuleTags.recurringRuleId, rule.id),
            eq(recurringTransactionRuleTags.userId, input.userId),
          ),
        );
      await insertLateCharge(tx, {
        userId: input.userId,
        source: { ...rule, origin: "regular", name: rule.name },
        charge: input.lateCharge,
        date: input.date,
        accountId: values.accountId,
        tagIds: tagIds.map((tag) => tag.tagId),
        link: { lateChargeSourceOccurrenceId: result.id },
      });
    }
    return result ? { recurringRuleId: result.recurringRuleId } : undefined;
  });
}
type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Records the interest and fines paid with a bill as an expense of the account owner, in the
 * category the user picked, linked to the bill so undoing or deleting it removes them too.
 */
async function insertLateCharge(
  tx: DatabaseTransaction,
  input: {
    userId: string;
    source: LateChargeSource & { name: string };
    charge: LateChargeInput;
    date: Date;
    accountId: string | null;
    tagIds: string[];
    link: { lateChargeSourceTransactionId: string } | { lateChargeSourceOccurrenceId: string };
  },
) {
  const [category] = await tx
    .select({ type: categories.type, isSystem: categories.isSystem })
    .from(categories)
    .where(and(eq(categories.id, input.charge.categoryId), eq(categories.userId, input.userId)));
  const plan = planLateCharge({
    source: input.source,
    amount: input.charge.amount,
    settledDate: date(input.date),
    category: category ?? null,
  });
  const [owner] = await tx
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.userId, input.userId), eq(people.role, "admin")))
    .orderBy(asc(people.createdAt))
    .limit(1);
  if (!owner || !input.accountId || !input.source.paymentMethod)
    throw new SettlementError("LATE_CHARGE_UNSUPPORTED");
  const [created] = await tx
    .insert(transactions)
    .values({
      userId: input.userId,
      personId: owner.id,
      type: "expense",
      origin: "lateCharge",
      condition: "single",
      paymentMethod: input.source.paymentMethod,
      name: plan.name,
      amount: plan.amount,
      settledAmount: plan.amount,
      settledDate: input.date,
      purchaseDate: input.date,
      period: plan.period,
      accountId: input.accountId,
      categoryId: input.charge.categoryId,
      boletoPaymentDate: input.source.paymentMethod === "boleto" ? input.date : null,
      isSettled: true,
      ...input.link,
    })
    .returning({ id: transactions.id });
  if (created && input.tagIds.length)
    await tx
      .insert(transactionTags)
      .values(
        input.tagIds.map((tagId) => ({ userId: input.userId, transactionId: created.id, tagId })),
      );
}

function date(value: Date) {
  return value.toISOString().slice(0, 10);
}
