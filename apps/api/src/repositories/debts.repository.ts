import {
  categories,
  db,
  debtAgreementInstallments,
  debtAgreements,
  debtEntries,
  debts,
  financialAccounts,
  people,
  transactions,
} from "@openmonetis/db";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, max, sql } from "drizzle-orm";
import type {
  DebtAgreementInstallmentRecord,
  DebtEntryRecord,
  DebtLedgerState,
  DebtLedgerWrite,
  DebtRecord,
  DebtsRepository,
} from "../services/debts.service";
import { categoryLabelSql } from "./categories.repository";

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | DatabaseTransaction;

const debtColumns = {
  id: debts.id,
  name: debts.name,
  note: debts.note,
  originalAmount: debts.originalAmount,
  originalDueDate: debts.originalDueDate,
  recordedAsExpense: debts.recordedAsExpense,
  paymentCategoryId: debts.paymentCategoryId,
  paymentCategoryName: categoryLabelSql(categories),
  agreementTotalAmount: debtAgreements.totalAmount,
  agreementInstallmentCount: debtAgreements.installmentCount,
  agreementFirstDueDate: debtAgreements.firstDueDate,
  createdAt: debts.createdAt,
  updatedAt: debts.updatedAt,
};

const entryColumns = {
  id: debtEntries.id,
  debtId: debtEntries.debtId,
  kind: debtEntries.kind,
  amount: debtEntries.amount,
  entryDate: debtEntries.entryDate,
  installmentNumber: debtEntries.installmentNumber,
  transactionId: debtEntries.transactionId,
  accountName: financialAccounts.name,
};

type DebtRow = Awaited<ReturnType<typeof selectDebts>>[number];

function toDebtRecord(row: DebtRow, installments: DebtAgreementInstallmentRecord[]): DebtRecord {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    originalAmount: row.originalAmount,
    originalDueDate: row.originalDueDate,
    recordedAsExpense: row.recordedAsExpense,
    paymentCategoryId: row.paymentCategoryId,
    paymentCategoryName: row.paymentCategoryId ? row.paymentCategoryName : null,
    agreement:
      row.agreementTotalAmount !== null &&
      row.agreementInstallmentCount !== null &&
      row.agreementFirstDueDate !== null
        ? {
            totalAmount: row.agreementTotalAmount,
            installmentCount: row.agreementInstallmentCount,
            firstDueDate: row.agreementFirstDueDate,
            installments,
          }
        : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function selectDebts(executor: Executor, userId: string) {
  return executor
    .select(debtColumns)
    .from(debts)
    .leftJoin(
      categories,
      and(eq(categories.id, debts.paymentCategoryId), eq(categories.userId, userId)),
    )
    .leftJoin(
      debtAgreements,
      and(eq(debtAgreements.debtId, debts.id), eq(debtAgreements.userId, userId)),
    );
}

function selectEntries(executor: Executor, userId: string) {
  return executor
    .select(entryColumns)
    .from(debtEntries)
    .leftJoin(
      transactions,
      and(eq(transactions.id, debtEntries.transactionId), eq(transactions.userId, userId)),
    )
    .leftJoin(
      financialAccounts,
      and(eq(financialAccounts.id, transactions.accountId), eq(financialAccounts.userId, userId)),
    );
}

async function readState(
  executor: Executor,
  id: string,
  userId: string,
): Promise<DebtLedgerState | null> {
  const [row] = await selectDebts(executor, userId)
    .where(and(eq(debts.id, id), eq(debts.userId, userId)))
    .limit(1);
  if (!row) return null;
  const [entries, installments] = await Promise.all([
    selectEntries(executor, userId)
      .where(and(eq(debtEntries.debtId, id), eq(debtEntries.userId, userId)))
      .orderBy(asc(debtEntries.position)),
    executor
      .select({
        debtId: debtAgreementInstallments.debtId,
        number: debtAgreementInstallments.number,
        amount: debtAgreementInstallments.amount,
        dueDate: debtAgreementInstallments.dueDate,
      })
      .from(debtAgreementInstallments)
      .where(
        and(eq(debtAgreementInstallments.debtId, id), eq(debtAgreementInstallments.userId, userId)),
      )
      .orderBy(asc(debtAgreementInstallments.number)),
  ]);
  return { debt: toDebtRecord(row, installments), entries: entries as DebtEntryRecord[] };
}

async function nextPosition(tx: DatabaseTransaction, debtId: string, userId: string) {
  const [row] = await tx
    .select({ position: max(debtEntries.position) })
    .from(debtEntries)
    .where(and(eq(debtEntries.debtId, debtId), eq(debtEntries.userId, userId)));
  return (row?.position ?? 0) + 1;
}

async function applyWrite(
  tx: DatabaseTransaction,
  debtId: string,
  userId: string,
  write: DebtLedgerWrite,
) {
  if (write.type === "undo") {
    if (write.entryId) {
      const [entry] = await tx
        .select({ transactionId: debtEntries.transactionId })
        .from(debtEntries)
        .where(and(eq(debtEntries.id, write.entryId), eq(debtEntries.userId, userId)));
      // The account movement goes first; its foreign key removes the entry with it.
      if (entry?.transactionId)
        await tx
          .delete(transactions)
          .where(and(eq(transactions.id, entry.transactionId), eq(transactions.userId, userId)));
      await tx
        .delete(debtEntries)
        .where(and(eq(debtEntries.id, write.entryId), eq(debtEntries.userId, userId)));
    }
    if (write.endsAgreement)
      await tx
        .delete(debtAgreements)
        .where(and(eq(debtAgreements.debtId, debtId), eq(debtAgreements.userId, userId)));
    return;
  }
  if (write.type === "updateAgreementInstallments") {
    await tx
      .update(debtAgreements)
      .set({ firstDueDate: write.firstDueDate })
      .where(and(eq(debtAgreements.debtId, debtId), eq(debtAgreements.userId, userId)));
    await tx
      .delete(debtAgreementInstallments)
      .where(
        and(
          eq(debtAgreementInstallments.debtId, debtId),
          eq(debtAgreementInstallments.userId, userId),
        ),
      );
    await tx.insert(debtAgreementInstallments).values(
      write.installments.map((item) => ({
        userId,
        debtId,
        number: item.number,
        amount: item.amount.toFixed(2),
        dueDate: item.dueDate,
      })),
    );
    return;
  }
  if (write.agreement) {
    await tx.insert(debtAgreements).values({
      userId,
      debtId,
      totalAmount: write.agreement.totalAmount.toFixed(2),
      installmentCount: write.agreement.installmentCount,
      firstDueDate: write.agreement.firstDueDate,
    });
    await tx.insert(debtAgreementInstallments).values(
      write.agreement.installments.map((item) => ({
        userId,
        debtId,
        number: item.number,
        amount: item.amount.toFixed(2),
        dueDate: item.dueDate,
      })),
    );
  }
  if (!write.entry) return;
  let transactionId: string | null = null;
  if (write.payment) {
    const [owner] = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.userId, userId), eq(people.role, "admin")))
      .limit(1);
    if (!owner) throw new Error("The account owner has no admin person");
    const date = new Date(`${write.payment.date}T00:00:00.000Z`);
    const [created] = await tx
      .insert(transactions)
      .values({
        userId,
        personId: owner.id,
        type: "expense",
        origin: write.payment.origin,
        condition: "single",
        paymentMethod: write.payment.paymentMethod,
        name: write.payment.name,
        amount: write.payment.amount,
        settledAmount: write.payment.amount,
        settledDate: date,
        purchaseDate: date,
        period: write.payment.period,
        accountId: write.payment.accountId,
        categoryId: write.payment.categoryId,
        boletoPaymentDate: write.payment.paymentMethod === "boleto" ? date : null,
        isSettled: true,
      })
      .returning({ id: transactions.id });
    transactionId = created?.id ?? null;
  }
  await tx.insert(debtEntries).values({
    userId,
    debtId,
    position: await nextPosition(tx, debtId, userId),
    kind: write.entry.kind,
    amount: (write.entry.amountCents / 100).toFixed(2),
    entryDate: write.entry.date,
    installmentNumber: write.entry.installmentNumber,
    transactionId,
  });
}

export const debtsRepository: DebtsRepository = {
  async listByUser(userId) {
    const [rows, entries, installments] = await Promise.all([
      selectDebts(db, userId)
        .where(eq(debts.userId, userId))
        .orderBy(asc(debts.originalDueDate), asc(debts.createdAt)),
      selectEntries(db, userId)
        .where(eq(debtEntries.userId, userId))
        .orderBy(asc(debtEntries.debtId), asc(debtEntries.position)),
      db
        .select({
          debtId: debtAgreementInstallments.debtId,
          number: debtAgreementInstallments.number,
          amount: debtAgreementInstallments.amount,
          dueDate: debtAgreementInstallments.dueDate,
        })
        .from(debtAgreementInstallments)
        .where(eq(debtAgreementInstallments.userId, userId))
        .orderBy(asc(debtAgreementInstallments.debtId), asc(debtAgreementInstallments.number)),
    ]);
    return {
      debts: rows.map((row) =>
        toDebtRecord(
          row,
          installments.filter((installment) => installment.debtId === row.id),
        ),
      ),
      entries: entries as DebtEntryRecord[],
    };
  },

  findByIdForUser(id, userId) {
    return readState(db, id, userId);
  },

  async findAccountForUser(id, userId) {
    const [account] = await db
      .select({ isArchived: financialAccounts.isArchived })
      .from(financialAccounts)
      .where(and(eq(financialAccounts.id, id), eq(financialAccounts.userId, userId)))
      .limit(1);
    return account ?? null;
  },

  async findCategoryForUser(id, userId) {
    const [category] = await db
      .select({ type: categories.type, isSystem: categories.isSystem })
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.userId, userId)))
      .limit(1);
    return category ?? null;
  },

  async findSystemExpenseCategoryId(name, userId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          eq(categories.name, name),
          eq(categories.type, "expense"),
          eq(categories.isSystem, true),
        ),
      )
      .limit(1);
    return category?.id ?? null;
  },

  async insert(data, openingEntry) {
    return db.transaction(async (tx) => {
      const [created] = await tx.insert(debts).values(data).returning({ id: debts.id });
      if (!created) throw new Error("Debt insert returned no row");
      if (openingEntry)
        await tx.insert(debtEntries).values({
          userId: data.userId,
          debtId: created.id,
          position: 1,
          kind: openingEntry.kind,
          amount: (openingEntry.amountCents / 100).toFixed(2),
          entryDate: openingEntry.date,
          installmentNumber: openingEntry.installmentNumber,
        });
      return created;
    });
  },

  async updateForUser(id, userId, data) {
    const [updated] = await db
      .update(debts)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(debts.id, id), eq(debts.userId, userId)))
      .returning({ id: debts.id });
    return Boolean(updated);
  },

  async deleteForUser(id, userId) {
    return db.transaction(async (tx) => {
      const [debt] = await tx
        .select({ id: debts.id })
        .from(debts)
        .where(and(eq(debts.id, id), eq(debts.userId, userId)))
        .for("update");
      if (!debt) return false;
      const payments = await tx
        .select({ transactionId: debtEntries.transactionId })
        .from(debtEntries)
        .where(
          and(
            eq(debtEntries.debtId, id),
            eq(debtEntries.userId, userId),
            isNotNull(debtEntries.transactionId),
          ),
        );
      const transactionIds = payments.flatMap((payment) =>
        payment.transactionId ? [payment.transactionId] : [],
      );
      if (transactionIds.length)
        await tx
          .delete(transactions)
          .where(and(eq(transactions.userId, userId), inArray(transactions.id, transactionIds)));
      await tx.delete(debts).where(and(eq(debts.id, id), eq(debts.userId, userId)));
      return true;
    });
  },

  async changeLedger(id, userId, plan) {
    return db.transaction(async (tx) => {
      // Lock the debt so concurrent changes are planned against the latest ledger.
      const [locked] = await tx
        .select({ id: debts.id })
        .from(debts)
        .where(and(eq(debts.id, id), eq(debts.userId, userId)))
        .for("update");
      if (!locked) return false;
      const state = await readState(tx, id, userId);
      if (!state) return false;
      await applyWrite(tx, id, userId, plan(state));
      await tx
        .update(debts)
        .set({ updatedAt: sql`now()` })
        .where(and(eq(debts.id, id), eq(debts.userId, userId)));
      return true;
    });
  },
};

export type DebtAgreementCashFlowInstallment = {
  debtId: string;
  debtName: string;
  debtNote: string | null;
  debtCreatedAt: Date;
  debtUpdatedAt: Date;
  recordedAsExpense: boolean;
  paymentCategoryId: string | null;
  paymentCategoryName: string | null;
  paymentCategoryLabel: string | null;
  paymentCategoryIcon: string | null;
  paymentCategoryParentId: string | null;
  paymentCategoryParentName: string | null;
  paymentCategoryParentIcon: string | null;
  installmentCount: number;
  number: number;
  amount: string;
  dueDate: string;
  isPaid: boolean;
  paidDate: string | null;
  paymentMethod: "pix" | "boleto" | "bank_transfer" | "debit_card" | "cash" | null;
  accountId: string | null;
  accountName: string | null;
  accountLogo: string | null;
};

/**
 * Lists scheduled installments of debt agreements owned by `userId` with their payment status
 * and category hierarchy, used by cash-flow, bills, commitments, budgets, and reports.
 */
export async function listDebtAgreementInstallmentsForUser(
  userId: string,
  options?: { startDueDate?: string; endDueDate?: string; pendingOnly?: boolean },
): Promise<DebtAgreementCashFlowInstallment[]> {
  const rows = await db
    .select({
      debtId: debtAgreementInstallments.debtId,
      debtName: debts.name,
      debtNote: debts.note,
      debtCreatedAt: debts.createdAt,
      debtUpdatedAt: debts.updatedAt,
      recordedAsExpense: debts.recordedAsExpense,
      paymentCategoryId: debts.paymentCategoryId,
      paymentCategoryName: categories.name,
      paymentCategoryLabel: categoryLabelSql(categories),
      paymentCategoryIcon: categories.icon,
      paymentCategoryParentId: categories.parentId,
      paymentCategoryParentName: sql<
        string | null
      >`(select p.name from categories p where p.id = ${categories.parentId} and p.user_id = ${userId})`,
      paymentCategoryParentIcon: sql<
        string | null
      >`(select p.icon from categories p where p.id = ${categories.parentId} and p.user_id = ${userId})`,
      installmentCount: debtAgreements.installmentCount,
      number: debtAgreementInstallments.number,
      amount: debtAgreementInstallments.amount,
      dueDate: debtAgreementInstallments.dueDate,
      entryId: debtEntries.id,
      entryDate: debtEntries.entryDate,
      paymentMethod: transactions.paymentMethod,
      accountId: financialAccounts.id,
      accountName: financialAccounts.name,
      accountLogo: financialAccounts.logo,
    })
    .from(debtAgreementInstallments)
    .innerJoin(
      debtAgreements,
      and(
        eq(debtAgreements.debtId, debtAgreementInstallments.debtId),
        eq(debtAgreements.userId, userId),
      ),
    )
    .innerJoin(debts, and(eq(debts.id, debtAgreementInstallments.debtId), eq(debts.userId, userId)))
    .leftJoin(
      categories,
      and(eq(categories.id, debts.paymentCategoryId), eq(categories.userId, userId)),
    )
    .leftJoin(
      debtEntries,
      and(
        eq(debtEntries.debtId, debtAgreementInstallments.debtId),
        eq(debtEntries.userId, userId),
        eq(debtEntries.kind, "payment"),
        eq(debtEntries.installmentNumber, debtAgreementInstallments.number),
      ),
    )
    .leftJoin(
      transactions,
      and(eq(transactions.id, debtEntries.transactionId), eq(transactions.userId, userId)),
    )
    .leftJoin(
      financialAccounts,
      and(eq(financialAccounts.id, transactions.accountId), eq(financialAccounts.userId, userId)),
    )
    .where(
      and(
        eq(debtAgreementInstallments.userId, userId),
        options?.startDueDate
          ? gte(debtAgreementInstallments.dueDate, options.startDueDate)
          : undefined,
        options?.endDueDate
          ? lte(debtAgreementInstallments.dueDate, options.endDueDate)
          : undefined,
        options?.pendingOnly ? isNull(debtEntries.id) : undefined,
      ),
    )
    .orderBy(asc(debtAgreementInstallments.dueDate), asc(debtAgreementInstallments.number));

  return rows.map((row) => ({
    debtId: row.debtId,
    debtName: row.debtName,
    debtNote: row.debtNote,
    debtCreatedAt: row.debtCreatedAt,
    debtUpdatedAt: row.debtUpdatedAt,
    recordedAsExpense: row.recordedAsExpense,
    paymentCategoryId: row.paymentCategoryId,
    paymentCategoryName: row.paymentCategoryName,
    paymentCategoryLabel: row.paymentCategoryId ? row.paymentCategoryLabel : null,
    paymentCategoryIcon: row.paymentCategoryIcon,
    paymentCategoryParentId: row.paymentCategoryParentId,
    paymentCategoryParentName: row.paymentCategoryParentName,
    paymentCategoryParentIcon: row.paymentCategoryParentIcon,
    installmentCount: row.installmentCount,
    number: row.number,
    amount: row.amount,
    dueDate: row.dueDate,
    isPaid: row.entryId !== null,
    paidDate: row.entryDate ?? null,
    paymentMethod:
      row.paymentMethod === "pix" ||
      row.paymentMethod === "boleto" ||
      row.paymentMethod === "bank_transfer" ||
      row.paymentMethod === "debit_card" ||
      row.paymentMethod === "cash"
        ? row.paymentMethod
        : null,
    accountId: row.accountId,
    accountName: row.accountName,
    accountLogo: row.accountLogo,
  }));
}
