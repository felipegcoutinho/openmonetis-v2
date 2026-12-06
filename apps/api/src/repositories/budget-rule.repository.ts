import {
  budgetRuleSettings,
  cards,
  categories,
  db,
  financialAccounts,
  people,
  recurringTransactionRules,
  recurringTransactionSplits,
  transactionSplits,
  transactions,
} from "@openmonetis/db";
import type {
  BudgetBucket,
  BudgetRuleActualEntry,
  BudgetRulePendingDebtInstallment,
  BudgetRuleRecurringEntry,
  BudgetRuleTargets,
} from "@openmonetis/domain/budget-rule";
import { resolveCardClosingRule } from "@openmonetis/domain/cards";
import { invoicePaymentCategoryName } from "@openmonetis/domain/categories";
import { getPeriodEndDateString } from "@openmonetis/shared/date-time";
import { and, asc, eq, gte, isNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { BudgetRuleRepository } from "../services/budget-rule.service";
import { listDebtAgreementInstallmentsForUser } from "./debts.repository";
import { effectiveRecurringEndDateSql } from "./recurring-transactions.repository";
import {
  effectiveSplitAmountSql,
  effectiveTransactionAmountSql,
  recurringOccurrenceOverridesSql,
} from "./settlements.repository";

const transactionPeople = alias(people, "budget_rule_transaction_people");
const splitPeople = alias(people, "budget_rule_split_people");
const recurringPeople = alias(people, "budget_rule_recurring_people");
const recurringSplitPeople = alias(people, "budget_rule_recurring_split_people");
const transactionAccounts = alias(financialAccounts, "budget_rule_transaction_accounts");
const transactionCardAccounts = alias(financialAccounts, "budget_rule_card_accounts");
const sourceAccounts = alias(financialAccounts, "budget_rule_source_accounts");
const destinationAccounts = alias(financialAccounts, "budget_rule_destination_accounts");
const recurringAccounts = alias(financialAccounts, "budget_rule_recurring_accounts");
const recurringCardAccounts = alias(financialAccounts, "budget_rule_recurring_card_accounts");
const recurringSourceAccounts = alias(financialAccounts, "budget_rule_recurring_source_accounts");
const recurringDestinationAccounts = alias(
  financialAccounts,
  "budget_rule_recurring_destination_accounts",
);
const parentCategories = alias(categories, "budget_rule_parent_categories");
const recurringParentCategories = alias(categories, "budget_rule_recurring_parent_categories");

const recurringOccurrenceAccountExclusionsSql = sql<Record<string, boolean>>`coalesce((
  select jsonb_object_agg(to_char(o.purchase_date, 'YYYY-MM-DD'), a.exclude_from_balance)
  from recurring_transaction_occurrences o
  inner join financial_accounts a on a.id = o.account_id and a.user_id = o.user_id
  where o.user_id = ${recurringTransactionRules.userId}
    and o.recurring_series_id = ${recurringTransactionRules.seriesId}
    and o.is_settled = true
), '{}'::jsonb)`.as("occurrence_account_exclusions");

export const budgetRuleRepository = {
  async getSettingsForUser(userId) {
    const [row] = await db
      .select({
        needsPercentage: budgetRuleSettings.needsPercentage,
        wantsPercentage: budgetRuleSettings.wantsPercentage,
        savingsPercentage: budgetRuleSettings.savingsPercentage,
      })
      .from(budgetRuleSettings)
      .where(eq(budgetRuleSettings.userId, userId))
      .limit(1);
    return row ?? null;
  },

  async upsertSettingsForUser(userId, targets: BudgetRuleTargets) {
    const [row] = await db
      .insert(budgetRuleSettings)
      .values({
        userId,
        needsPercentage: targets.needsPercentage,
        wantsPercentage: targets.wantsPercentage,
        savingsPercentage: targets.savingsPercentage,
      })
      .onConflictDoUpdate({
        target: budgetRuleSettings.userId,
        set: {
          needsPercentage: targets.needsPercentage,
          wantsPercentage: targets.wantsPercentage,
          savingsPercentage: targets.savingsPercentage,
          updatedAt: new Date(),
        },
      })
      .returning({
        needsPercentage: budgetRuleSettings.needsPercentage,
        wantsPercentage: budgetRuleSettings.wantsPercentage,
        savingsPercentage: budgetRuleSettings.savingsPercentage,
      });
    return row as BudgetRuleTargets;
  },

  async listActualEntriesForUser(userId, startPeriod, endPeriod): Promise<BudgetRuleActualEntry[]> {
    const rows = await db
      .select({
        id: transactions.id,
        splitId: transactionSplits.id,
        name: transactions.name,
        purchaseDate: transactions.purchaseDate,
        period: transactions.period,
        type: transactions.type,
        origin: transactions.origin,
        condition: transactions.condition,
        budgetBucket: transactions.budgetBucket,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        parentCategoryName: parentCategories.name,
        categoryIcon: categories.icon,
        destinationAccountType: destinationAccounts.type,
        excludeFromBalance:
          sql<boolean>`coalesce(${transactionAccounts.excludeFromBalance}, ${transactionCardAccounts.excludeFromBalance}, ${sourceAccounts.excludeFromBalance}, false)`.as(
            "exclude_from_balance",
          ),
        amount:
          sql<string>`case when ${transactionSplits.id} is not null then ${effectiveSplitAmountSql} else ${effectiveTransactionAmountSql} end`.as(
            "amount",
          ),
      })
      .from(transactions)
      .leftJoin(cards, and(eq(transactions.cardId, cards.id), eq(cards.userId, userId)))
      .leftJoin(
        transactionAccounts,
        and(
          eq(transactions.accountId, transactionAccounts.id),
          eq(transactionAccounts.userId, userId),
        ),
      )
      .leftJoin(
        transactionCardAccounts,
        and(
          eq(cards.accountId, transactionCardAccounts.id),
          eq(transactionCardAccounts.userId, userId),
        ),
      )
      .leftJoin(
        sourceAccounts,
        and(eq(transactions.sourceAccountId, sourceAccounts.id), eq(sourceAccounts.userId, userId)),
      )
      .leftJoin(
        destinationAccounts,
        and(
          eq(transactions.destinationAccountId, destinationAccounts.id),
          eq(destinationAccounts.userId, userId),
        ),
      )
      .innerJoin(
        transactionPeople,
        and(eq(transactions.personId, transactionPeople.id), eq(transactionPeople.userId, userId)),
      )
      .leftJoin(
        transactionSplits,
        and(
          eq(transactionSplits.transactionId, transactions.id),
          eq(transactionSplits.userId, userId),
        ),
      )
      .leftJoin(
        splitPeople,
        and(eq(transactionSplits.personId, splitPeople.id), eq(splitPeople.userId, userId)),
      )
      .leftJoin(
        categories,
        and(eq(transactions.categoryId, categories.id), eq(categories.userId, userId)),
      )
      .leftJoin(
        parentCategories,
        and(eq(categories.parentId, parentCategories.id), eq(parentCategories.userId, userId)),
      )
      .where(
        and(
          eq(transactions.userId, userId),
          or(
            isNull(categories.id),
            ne(categories.name, invoicePaymentCategoryName),
            eq(categories.isSystem, false),
          ),
          gte(transactions.period, startPeriod),
          lte(transactions.period, endPeriod),
          or(
            and(isNull(transactionSplits.id), eq(transactionPeople.role, "admin")),
            eq(splitPeople.role, "admin"),
          ),
        ),
      )
      .orderBy(asc(transactions.period), asc(transactions.purchaseDate), asc(transactions.id));

    return rows.map((row) => ({
      id: row.splitId ? `${row.id}:${row.splitId}` : row.id,
      recordId: row.id,
      name: row.name,
      date: row.purchaseDate.toISOString().slice(0, 10),
      period: row.period,
      type: row.type,
      origin: row.origin,
      condition: row.condition,
      amount: row.amount,
      budgetBucket: row.budgetBucket,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      parentCategoryName: row.parentCategoryName,
      categoryIcon: row.categoryIcon,
      destinationAccountType: row.destinationAccountType,
      excludeFromBalance: row.excludeFromBalance,
    }));
  },

  async listRecurringRulesForUser(userId, periodEnd): Promise<BudgetRuleRecurringEntry[]> {
    const rows = await db
      .select({
        id: recurringTransactionRules.id,
        name: recurringTransactionRules.name,
        type: recurringTransactionRules.type,
        budgetBucket: recurringTransactionRules.budgetBucket,
        categoryId: recurringTransactionRules.categoryId,
        categoryName: categories.name,
        parentCategoryName: recurringParentCategories.name,
        categoryIcon: categories.icon,
        destinationAccountType: recurringDestinationAccounts.type,
        amount:
          sql<string>`case when ${recurringTransactionSplits.id} is not null then ${recurringTransactionSplits.amount} else ${recurringTransactionRules.amount} end`.as(
            "amount",
          ),
        anchorDate: recurringTransactionRules.anchorDate,
        startDate: recurringTransactionRules.startDate,
        endDate: effectiveRecurringEndDateSql,
        configuredEndDate: sql<
          string | null
        >`to_char(${recurringTransactionRules.recurrenceEndDate}, 'YYYY-MM-DD')`.as(
          "configured_end_date",
        ),
        occurrenceOverrides: recurringOccurrenceOverridesSql,
        excludeFromBalance:
          sql<boolean>`coalesce(${recurringAccounts.excludeFromBalance}, ${recurringCardAccounts.excludeFromBalance}, ${recurringSourceAccounts.excludeFromBalance}, false)`.as(
            "exclude_from_balance",
          ),
        occurrenceAccountExclusions: recurringOccurrenceAccountExclusionsSql,
        allocationPersonId:
          sql<string>`coalesce(${recurringTransactionSplits.personId}, ${recurringTransactionRules.personId})`.as(
            "allocation_person_id",
          ),
        frequency: recurringTransactionRules.frequency,
        paymentMethod: recurringTransactionRules.paymentMethod,
        dueDate: recurringTransactionRules.dueDate,
        status: recurringTransactionRules.status,
        isSettled: recurringTransactionRules.isSettled,
        cardClosingDay: cards.closingDay,
        cardClosingRuleType: cards.closingRuleType,
        cardClosingOffsetDays: cards.closingOffsetDays,
        cardClosingOffsetMode: cards.closingOffsetMode,
        cardClosingDayPurchasesNextInvoice: cards.closingDayPurchasesNextInvoice,
        cardDueDay: cards.dueDay,
      })
      .from(recurringTransactionRules)
      .innerJoin(
        recurringPeople,
        and(
          eq(recurringTransactionRules.personId, recurringPeople.id),
          eq(recurringPeople.userId, userId),
        ),
      )
      .leftJoin(
        recurringTransactionSplits,
        and(
          eq(recurringTransactionSplits.recurringRuleId, recurringTransactionRules.id),
          eq(recurringTransactionSplits.userId, userId),
        ),
      )
      .leftJoin(
        recurringSplitPeople,
        and(
          eq(recurringTransactionSplits.personId, recurringSplitPeople.id),
          eq(recurringSplitPeople.userId, userId),
        ),
      )
      .leftJoin(
        categories,
        and(eq(recurringTransactionRules.categoryId, categories.id), eq(categories.userId, userId)),
      )
      .leftJoin(
        recurringParentCategories,
        and(
          eq(categories.parentId, recurringParentCategories.id),
          eq(recurringParentCategories.userId, userId),
        ),
      )
      .leftJoin(
        cards,
        and(eq(recurringTransactionRules.cardId, cards.id), eq(cards.userId, userId)),
      )
      .leftJoin(
        recurringAccounts,
        and(
          eq(recurringTransactionRules.accountId, recurringAccounts.id),
          eq(recurringAccounts.userId, userId),
        ),
      )
      .leftJoin(
        recurringCardAccounts,
        and(
          eq(cards.accountId, recurringCardAccounts.id),
          eq(recurringCardAccounts.userId, userId),
        ),
      )
      .leftJoin(
        recurringSourceAccounts,
        and(
          eq(recurringTransactionRules.sourceAccountId, recurringSourceAccounts.id),
          eq(recurringSourceAccounts.userId, userId),
        ),
      )
      .leftJoin(
        recurringDestinationAccounts,
        and(
          eq(recurringTransactionRules.destinationAccountId, recurringDestinationAccounts.id),
          eq(recurringDestinationAccounts.userId, userId),
        ),
      )
      .where(
        and(
          eq(recurringTransactionRules.userId, userId),
          or(
            isNull(categories.id),
            ne(categories.name, invoicePaymentCategoryName),
            eq(categories.isSystem, false),
          ),
          lte(recurringTransactionRules.startDate, new Date(periodEnd.getTime() + 32 * 86_400_000)),
          or(
            and(isNull(recurringTransactionSplits.id), eq(recurringPeople.role, "admin")),
            eq(recurringSplitPeople.role, "admin"),
          ),
        ),
      )
      .orderBy(asc(recurringTransactionRules.startDate), asc(recurringTransactionRules.id));

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.type,
      amount: row.amount,
      budgetBucket: row.budgetBucket,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      parentCategoryName: row.parentCategoryName,
      categoryIcon: row.categoryIcon,
      destinationAccountType: row.destinationAccountType,
      anchorDate: row.anchorDate.toISOString().slice(0, 10),
      startDate: row.startDate.toISOString().slice(0, 10),
      endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
      configuredEndDate: row.configuredEndDate,
      occurrenceOverrides: row.occurrenceOverrides,
      excludeFromBalance: row.excludeFromBalance,
      occurrenceAccountExclusions: row.occurrenceAccountExclusions,
      allocationPersonId: row.allocationPersonId,
      frequency: row.frequency,
      paymentMethod: row.paymentMethod,
      dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null,
      status: row.status,
      isSettled: row.isSettled,
      card:
        row.cardClosingRuleType !== null && row.cardDueDay !== null
          ? {
              closingDay: row.cardClosingDay,
              closingRule: resolveCardClosingRule({
                closingRuleType: row.cardClosingRuleType,
                closingDay: row.cardClosingDay,
                closingOffsetDays: row.cardClosingOffsetDays,
                closingOffsetMode: row.cardClosingOffsetMode,
                closingDayPurchasesNextInvoice: row.cardClosingDayPurchasesNextInvoice ?? false,
              }),
              dueDay: row.cardDueDay,
            }
          : null,
    }));
  },

  async listPendingDebtAgreementInstallmentsForUser(
    userId,
    startPeriod,
    endPeriod,
  ): Promise<BudgetRulePendingDebtInstallment[]> {
    const items = await listDebtAgreementInstallmentsForUser(userId, {
      startDueDate: `${startPeriod}-01`,
      endDueDate: getPeriodEndDateString(endPeriod),
      pendingOnly: true,
    });
    return items.map((item) => ({
      id: item.debtId,
      name: item.debtName,
      categoryId: item.paymentCategoryId,
      categoryName: item.paymentCategoryLabel,
      categoryIcon: item.paymentCategoryIcon,
      recordedAsExpense: item.recordedAsExpense,
      amount: item.amount,
      dueDate: item.dueDate,
    }));
  },

  async findTransactionClassificationTargetForUser(id, userId) {
    const [row] = await db
      .select({
        id: transactions.id,
        type: transactions.type,
        origin: transactions.origin,
        transferId: transactions.transferId,
        belongsToAdmin: sql<boolean>`(
          (
            not exists (
              select 1
              from transaction_splits ts
              where ts.transaction_id = ${transactions.id}
                and ts.user_id = ${transactions.userId}
            )
            and ${transactionPeople.role} = 'admin'
          )
          or exists (
            select 1
            from transaction_splits ts
            inner join people p on p.id = ts.person_id and p.user_id = ts.user_id
            where ts.transaction_id = ${transactions.id}
              and ts.user_id = ${transactions.userId}
              and p.role = 'admin'
          )
        )`.as("belongs_to_admin"),
      })
      .from(transactions)
      .innerJoin(
        transactionPeople,
        and(eq(transactions.personId, transactionPeople.id), eq(transactionPeople.userId, userId)),
      )
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .limit(1);
    return row ?? null;
  },

  async updateTransactionBudgetBucketForUser(id, userId, budgetBucket: BudgetBucket | null) {
    return db.transaction(async (transaction) => {
      const [target] = await transaction
        .select({
          id: transactions.id,
          transferId: transactions.transferId,
          seriesId: transactions.seriesId,
        })
        .from(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
        .limit(1);
      if (!target) return false;
      const scopeCondition = target.transferId
        ? and(eq(transactions.origin, "regular"), eq(transactions.transferId, target.transferId))
        : target.seriesId
          ? and(eq(transactions.origin, "regular"), eq(transactions.seriesId, target.seriesId))
          : eq(transactions.id, id);
      await transaction
        .update(transactions)
        .set({ budgetBucket, updatedAt: new Date() })
        .where(and(eq(transactions.userId, userId), scopeCondition));
      return true;
    });
  },

  async findRecurringRuleClassificationTargetForUser(id, userId) {
    const [row] = await db
      .select({
        id: recurringTransactionRules.id,
        type: recurringTransactionRules.type,
        belongsToAdmin: sql<boolean>`(
          (
            not exists (
              select 1
              from recurring_transaction_splits rs
              where rs.recurring_rule_id = ${recurringTransactionRules.id}
                and rs.user_id = ${recurringTransactionRules.userId}
            )
            and ${recurringPeople.role} = 'admin'
          )
          or exists (
            select 1
            from recurring_transaction_splits rs
            inner join people p on p.id = rs.person_id and p.user_id = rs.user_id
            where rs.recurring_rule_id = ${recurringTransactionRules.id}
              and rs.user_id = ${recurringTransactionRules.userId}
              and p.role = 'admin'
          )
        )`.as("belongs_to_admin"),
      })
      .from(recurringTransactionRules)
      .innerJoin(
        recurringPeople,
        and(
          eq(recurringTransactionRules.personId, recurringPeople.id),
          eq(recurringPeople.userId, userId),
        ),
      )
      .where(
        and(eq(recurringTransactionRules.id, id), eq(recurringTransactionRules.userId, userId)),
      )
      .limit(1);
    return row ?? null;
  },

  async updateRecurringRuleBudgetBucketForUser(id, userId, budgetBucket: BudgetBucket | null) {
    const [updated] = await db
      .update(recurringTransactionRules)
      .set({ budgetBucket, updatedAt: new Date() })
      .where(
        and(eq(recurringTransactionRules.id, id), eq(recurringTransactionRules.userId, userId)),
      )
      .returning({ id: recurringTransactionRules.id });
    return Boolean(updated);
  },
} satisfies BudgetRuleRepository;
