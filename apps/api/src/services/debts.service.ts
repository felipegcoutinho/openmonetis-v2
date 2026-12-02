import { invoicePaymentCategoryName } from "@openmonetis/domain/categories";
import {
  type DebtAgreementScheduleItem,
  type DebtAgreementTerms,
  type DebtEntry,
  type DebtEntryKind,
  DebtError,
  type DebtPaymentMethod,
  getDebtPaymentName,
  getDebtPaymentOrigin,
  planDebtAgreement,
  planDebtAgreementInstallmentsUpdate,
  planDebtBalanceUpdate,
  planDebtInstallmentPayment,
  planDebtOpening,
  planDebtPayment,
  planDebtUndo,
  summarizeDebt,
} from "@openmonetis/domain/debts";
import { getPeriodFromDate, type TransactionOrigin } from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import type {
  CreateDebtInput,
  DebtAgreementInput,
  DebtBalanceUpdateInput,
  DebtInstallmentPaymentInput,
  DebtOutput,
  DebtPaymentInput,
  DebtsOutput,
  UpdateDebtAgreementInstallmentsInput,
  UpdateDebtInput,
} from "@openmonetis/validators/debts";
import { badRequest, notFound } from "../utils/errors";

export type DebtAgreementInstallmentRecord = {
  debtId: string;
  number: number;
  amount: string;
  dueDate: string;
};

export type DebtRecord = {
  id: string;
  name: string;
  note: string | null;
  originalAmount: string;
  originalDueDate: string;
  recordedAsExpense: boolean;
  paymentCategoryId: string | null;
  paymentCategoryName: string | null;
  agreement: {
    totalAmount: string;
    installmentCount: number;
    firstDueDate: string;
    installments: DebtAgreementInstallmentRecord[];
  } | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DebtEntryRecord = {
  id: string;
  debtId: string;
  kind: DebtEntryKind;
  amount: string;
  entryDate: string;
  installmentNumber: number | null;
  transactionId: string | null;
  accountName: string | null;
};

/** The account movement of a debt payment, written with its ledger entry. */
export type DebtPaymentTransactionDraft = {
  origin: TransactionOrigin;
  name: string;
  amount: string;
  date: string;
  period: string;
  accountId: string;
  paymentMethod: DebtPaymentMethod;
  categoryId: string | null;
};

export type DebtLedgerState = {
  debt: DebtRecord;
  entries: DebtEntryRecord[];
};

/** What a ledger change writes, decided from the state read under the debt's lock. */
export type DebtLedgerWrite =
  | {
      type: "record";
      entry: DebtEntry | null;
      payment?: DebtPaymentTransactionDraft;
      agreement?: DebtAgreementTerms & { installments: readonly DebtAgreementScheduleItem[] };
    }
  | {
      type: "updateAgreementInstallments";
      firstDueDate: string;
      installments: readonly DebtAgreementScheduleItem[];
    }
  | { type: "undo"; entryId: string | null; endsAgreement: boolean };

export type DebtsRepository = {
  listByUser(userId: string): Promise<{ debts: DebtRecord[]; entries: DebtEntryRecord[] }>;
  findByIdForUser(id: string, userId: string): Promise<DebtLedgerState | null>;
  findAccountForUser(id: string, userId: string): Promise<{ isArchived: boolean } | null>;
  findCategoryForUser(
    id: string,
    userId: string,
  ): Promise<{ type: "income" | "expense"; isSystem: boolean } | null>;
  findSystemExpenseCategoryId(name: string, userId: string): Promise<string | null>;
  insert(
    data: {
      userId: string;
      name: string;
      note: string | null;
      originalAmount: string;
      originalDueDate: string;
      recordedAsExpense: boolean;
      paymentCategoryId: string | null;
    },
    openingEntry: DebtEntry | null,
  ): Promise<{ id: string }>;
  updateForUser(
    id: string,
    userId: string,
    data: { name?: string; note?: string | null; paymentCategoryId?: string | null },
  ): Promise<boolean>;
  /** Removes the debt, its ledger and the account movements of its payments. */
  deleteForUser(id: string, userId: string): Promise<boolean>;
  /**
   * Locks the debt, reads its ledger and writes what `plan` decides in the same transaction.
   * Returns false when the debt does not exist for the user.
   */
  changeLedger(
    id: string,
    userId: string,
    plan: (state: DebtLedgerState) => DebtLedgerWrite,
  ): Promise<boolean>;
};

const debtErrorMessages: Record<DebtError["code"], string> = {
  debt_invalid_amount: "Amount must be positive with at most two decimals",
  debt_date_future: "Date cannot be in the future",
  debt_already_paid: "The debt is already paid",
  debt_has_agreement: "The debt has an agreement; pay its installments instead",
  debt_without_agreement: "The debt has no agreement",
  debt_balance_unchanged: "The balance did not change",
  debt_payment_exceeds_balance: "The payment exceeds the debt balance",
  debt_invalid_agreement: "Invalid agreement terms",
  debt_invalid_down_payment: "Invalid down payment for the agreement",
  debt_agreement_total_mismatch: "Installment amounts must add up to the agreement total",
  debt_installment_not_found: "Installment not found",
  debt_installment_already_paid: "The installment is already paid",
  debt_nothing_to_undo: "There is nothing to undo",
};

function translateDebtError(error: unknown): never {
  if (error instanceof DebtError) throw badRequest(debtErrorMessages[error.code], error.code);
  throw error;
}

function toLedgerEntry(entry: DebtEntryRecord): DebtEntry {
  return {
    kind: entry.kind,
    amountCents: Math.round(Number(entry.amount) * 100),
    date: entry.entryDate,
    installmentNumber: entry.installmentNumber,
  };
}

function toLedgerEntries(entries: readonly DebtEntryRecord[]): DebtEntry[] {
  return entries.map(toLedgerEntry);
}

function toAgreementTerms(debt: DebtRecord): DebtAgreementTerms | null {
  return debt.agreement
    ? {
        totalAmount: Number(debt.agreement.totalAmount),
        installmentCount: debt.agreement.installmentCount,
        firstDueDate: debt.agreement.firstDueDate,
        installments: debt.agreement.installments.length
          ? debt.agreement.installments.map((item) => ({
              number: item.number,
              amount: Number(item.amount),
              dueDate: item.dueDate,
            }))
          : undefined,
      }
    : null;
}

function ledgerOf(state: DebtLedgerState) {
  return {
    originalAmount: Number(state.debt.originalAmount),
    entries: toLedgerEntries(state.entries),
    hasAgreement: state.debt.agreement !== null,
    agreement: toAgreementTerms(state.debt),
  };
}

function toOutput(debt: DebtRecord, entries: DebtEntryRecord[], today: string): DebtOutput {
  const agreement = toAgreementTerms(debt);
  const summary = summarizeDebt({
    originalAmount: Number(debt.originalAmount),
    originalDueDate: debt.originalDueDate,
    entries: toLedgerEntries(entries),
    agreement,
    today,
  });
  return {
    id: debt.id,
    name: debt.name,
    note: debt.note,
    originalAmount: summary.originalAmount,
    originalDueDate: debt.originalDueDate,
    recordedAsExpense: debt.recordedAsExpense,
    paymentCategoryId: debt.paymentCategoryId,
    paymentCategoryName: debt.paymentCategoryName,
    status: summary.status,
    balance: summary.balance,
    accruedAmount: summary.accruedAmount,
    agreementAdjustment: summary.agreementAdjustment,
    paidAmount: summary.paidAmount,
    daysOverdue: summary.daysOverdue,
    agreement: agreement
      ? {
          totalAmount: agreement.totalAmount,
          installmentCount: agreement.installmentCount,
          firstDueDate: agreement.firstDueDate,
          installments: summary.installments,
        }
      : null,
    nextInstallment: summary.nextInstallment,
    overdueInstallmentCount: summary.overdueInstallmentCount,
    entries: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      amount: Number(entry.amount),
      date: entry.entryDate,
      installmentNumber: entry.installmentNumber,
      transactionId: entry.transactionId,
      accountName: entry.accountName,
    })),
    createdAt: debt.createdAt.toISOString(),
    updatedAt: debt.updatedAt.toISOString(),
  };
}

export function createDebtsService(
  repository: DebtsRepository,
  today: () => string = getCurrentDateInBrazil,
) {
  async function get(id: string, userId: string) {
    const state = await repository.findByIdForUser(id, userId);
    if (!state) throw notFound("Debt not found", "debt_not_found");
    return toOutput(state.debt, state.entries, today());
  }

  async function assertExpenseCategory(categoryId: string, userId: string) {
    const category = await repository.findCategoryForUser(categoryId, userId);
    if (category?.type !== "expense" || category.isSystem)
      throw badRequest("Choose an expense category", "debt_category_invalid");
  }

  async function assertAccount(accountId: string, userId: string) {
    const account = await repository.findAccountForUser(accountId, userId);
    if (!account || account.isArchived) throw notFound("Account not found", "account_not_found");
  }

  /**
   * A payment of a debt already counted goes to the system payments category, like an invoice
   * payment; any other payment is an expense in the category the user chose.
   */
  async function resolvePaymentCategory(
    debt: DebtRecord,
    categoryId: string | null | undefined,
    userId: string,
  ) {
    if (debt.recordedAsExpense)
      return repository.findSystemExpenseCategoryId(invoicePaymentCategoryName, userId);
    const chosen = categoryId ?? debt.paymentCategoryId;
    if (!chosen)
      throw badRequest("Choose a category for the payment", "debt_payment_category_required");
    await assertExpenseCategory(chosen, userId);
    return chosen;
  }

  async function change(
    id: string,
    userId: string,
    plan: (state: DebtLedgerState) => DebtLedgerWrite,
  ) {
    let changed: boolean;
    try {
      changed = await repository.changeLedger(id, userId, plan);
    } catch (error) {
      translateDebtError(error);
    }
    if (!changed) throw notFound("Debt not found", "debt_not_found");
    return get(id, userId);
  }

  async function prepareStandalone(id: string, userId: string) {
    const state = await repository.findByIdForUser(id, userId);
    if (!state) throw notFound("Debt not found", "debt_not_found");
    return state;
  }

  return {
    async list(userId: string): Promise<DebtsOutput> {
      const { debts, entries } = await repository.listByUser(userId);
      const date = today();
      const items = debts.map((debt) =>
        toOutput(
          debt,
          entries.filter((entry) => entry.debtId === debt.id),
          date,
        ),
      );
      const active = items.filter((item) => item.status !== "paid");
      const sumCents = (values: number[]) =>
        values.reduce((total, value) => total + Math.round(value * 100), 0) / 100;
      return {
        items,
        totals: {
          balance: sumCents(active.map((item) => item.balance)),
          originalAmount: sumCents(active.map((item) => item.originalAmount)),
          accruedAmount: sumCents(active.map((item) => item.accruedAmount)),
          paidAmount: sumCents(active.map((item) => item.paidAmount)),
          activeCount: active.length,
        },
      };
    },

    get,

    async create(input: CreateDebtInput, userId: string) {
      if (input.paymentCategoryId) await assertExpenseCategory(input.paymentCategoryId, userId);
      let opening: ReturnType<typeof planDebtOpening>;
      try {
        opening = planDebtOpening({
          originalAmount: input.originalAmount,
          originalDueDate: input.originalDueDate,
          currentBalance: input.currentBalance,
          today: today(),
        });
      } catch (error) {
        translateDebtError(error);
      }
      const created = await repository.insert(
        {
          userId,
          name: input.name,
          note: input.note ?? null,
          originalAmount: opening.originalAmount.toFixed(2),
          originalDueDate: input.originalDueDate,
          recordedAsExpense: input.recordedAsExpense,
          paymentCategoryId: input.paymentCategoryId ?? null,
        },
        opening.initialUpdate,
      );
      return get(created.id, userId);
    },

    async update(id: string, input: UpdateDebtInput, userId: string) {
      if (input.paymentCategoryId) await assertExpenseCategory(input.paymentCategoryId, userId);
      if (!(await repository.updateForUser(id, userId, input)))
        throw notFound("Debt not found", "debt_not_found");
      return get(id, userId);
    },

    async remove(id: string, userId: string) {
      if (!(await repository.deleteForUser(id, userId)))
        throw notFound("Debt not found", "debt_not_found");
      return { id };
    },

    updateBalance(id: string, input: DebtBalanceUpdateInput, userId: string) {
      const date = today();
      return change(id, userId, (state) => ({
        type: "record",
        entry: planDebtBalanceUpdate(ledgerOf(state), { ...input, today: date }),
      }));
    },

    async pay(id: string, input: DebtPaymentInput, userId: string) {
      const { debt } = await prepareStandalone(id, userId);
      await assertAccount(input.accountId, userId);
      const categoryId = await resolvePaymentCategory(debt, input.categoryId, userId);
      const date = today();
      return change(id, userId, (state) => {
        const entry = planDebtPayment(ledgerOf(state), {
          amount: input.amount,
          date: input.date,
          today: date,
        });
        return {
          type: "record",
          entry,
          payment: {
            origin: getDebtPaymentOrigin(state.debt.recordedAsExpense),
            name: getDebtPaymentName(state.debt.name),
            amount: (entry.amountCents / 100).toFixed(2),
            date: input.date,
            period: getPeriodFromDate(input.date),
            accountId: input.accountId,
            paymentMethod: input.paymentMethod,
            categoryId,
          },
        };
      });
    },

    renegotiate(id: string, input: DebtAgreementInput, userId: string) {
      const date = today();
      return change(id, userId, (state) => {
        const plan = planDebtAgreement(ledgerOf(state), { ...input, today: date });
        return { type: "record", entry: plan.entry, agreement: plan.terms };
      });
    },

    updateAgreementInstallments(
      id: string,
      input: UpdateDebtAgreementInstallmentsInput,
      userId: string,
    ) {
      return change(id, userId, (state) => {
        const plan = planDebtAgreementInstallmentsUpdate(ledgerOf(state), input);
        return {
          type: "updateAgreementInstallments",
          firstDueDate: plan.firstDueDate,
          installments: plan.installments,
        };
      });
    },

    async payInstallment(
      id: string,
      installmentNumber: number,
      input: DebtInstallmentPaymentInput,
      userId: string,
    ) {
      const { debt } = await prepareStandalone(id, userId);
      await assertAccount(input.accountId, userId);
      const categoryId = await resolvePaymentCategory(debt, input.categoryId, userId);
      const date = today();
      return change(id, userId, (state) => {
        const ledger = ledgerOf(state);
        const entry = planDebtInstallmentPayment(ledger, {
          installmentNumber,
          date: input.date,
          today: date,
        });
        return {
          type: "record",
          entry,
          payment: {
            origin: getDebtPaymentOrigin(state.debt.recordedAsExpense),
            name: getDebtPaymentName(state.debt.name, {
              number: installmentNumber,
              count: ledger.agreement?.installmentCount ?? installmentNumber,
              isDownPayment: installmentNumber === 0,
            }),
            amount: (entry.amountCents / 100).toFixed(2),
            date: input.date,
            period: getPeriodFromDate(input.date),
            accountId: input.accountId,
            paymentMethod: input.paymentMethod,
            categoryId,
          },
        };
      });
    },

    undo(id: string, userId: string) {
      return change(id, userId, (state) => {
        const plan = planDebtUndo(
          state.entries.map((record) => ({ ...toLedgerEntry(record), id: record.id })),
          state.debt.agreement !== null,
        );
        return { type: "undo", entryId: plan.entry?.id ?? null, endsAgreement: plan.endsAgreement };
      });
    },
  };
}

export type DebtsService = ReturnType<typeof createDebtsService>;
