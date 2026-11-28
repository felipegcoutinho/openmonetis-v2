import { fromCents, toCents } from "./money";
import type { TransactionOrigin } from "./transactions";

/**
 * A debt is money owed outside the accounts: an old bill, a collection, an agreement to come.
 * Its balance is never stored; it is the original amount plus a ledger of entries, so the
 * original value is never lost and every change can be undone in the order it was made.
 */

/**
 * - `balanceUpdate`: the creditor's new balance, recorded as the difference (interest, fines or a
 *   discount) on that date.
 * - `payment`: money paid from an account, standalone or for an agreement installment.
 * - `agreement`: the difference between the balance and the total agreed when renegotiating.
 */
export const debtEntryKinds = ["balanceUpdate", "payment", "agreement"] as const;
export type DebtEntryKind = (typeof debtEntryKinds)[number];

export const debtStatuses = ["open", "renegotiated", "paid"] as const;
export type DebtStatus = (typeof debtStatuses)[number];

/** Debts are paid from an account; a card payment would become a new card debt. */
export const debtPaymentMethods = ["pix", "boleto", "bank_transfer", "debit_card", "cash"] as const;
export type DebtPaymentMethod = (typeof debtPaymentMethods)[number];

export const minimumDebtAgreementInstallments = 1;
export const maximumDebtAgreementInstallments = 120;
const maximumMoneyCents = 99_999_999_999;
const transactionNameMaxLength = 160;
const millisecondsPerDay = 86_400_000;

export const debtErrorCodes = [
  "debt_invalid_amount",
  "debt_date_future",
  "debt_already_paid",
  "debt_has_agreement",
  "debt_without_agreement",
  "debt_balance_unchanged",
  "debt_payment_exceeds_balance",
  "debt_invalid_agreement",
  "debt_installment_not_found",
  "debt_installment_already_paid",
  "debt_nothing_to_undo",
] as const;
export type DebtErrorCode = (typeof debtErrorCodes)[number];

export class DebtError extends Error {
  constructor(public readonly code: DebtErrorCode) {
    super(code);
  }
}

export type DebtEntry = {
  kind: DebtEntryKind;
  /** Signed effect on the balance, in cents: positive raises it, negative lowers it. */
  amountCents: number;
  date: string;
  /** Agreement installment a payment settles, when it does. */
  installmentNumber: number | null;
};

export type DebtAgreementTerms = {
  totalAmount: number;
  installmentCount: number;
  firstDueDate: string;
};

export type DebtAgreementInstallment = {
  number: number;
  amount: number;
  dueDate: string;
  isPaid: boolean;
  isOverdue: boolean;
};

function toPositiveCents(amount: number) {
  if (!Number.isFinite(amount) || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001)
    throw new DebtError("debt_invalid_amount");
  const cents = toCents(amount);
  if (cents < 1 || cents > maximumMoneyCents) throw new DebtError("debt_invalid_amount");
  return cents;
}

function assertNotFuture(date: string, today: string) {
  if (date > today) throw new DebtError("debt_date_future");
}

function sumCents(entries: readonly DebtEntry[], kind?: DebtEntryKind) {
  return entries
    .filter((entry) => kind === undefined || entry.kind === kind)
    .reduce((total, entry) => total + entry.amountCents, 0);
}

/** Calendar date `months` later, keeping the day or the last day of a shorter month. */
export function addMonthsToDate(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / millisecondsPerDay,
  );
}

/** Installments of an agreement: the total split in cents, the remainder on the first ones. */
export function getDebtAgreementInstallments(
  terms: DebtAgreementTerms,
  entries: readonly DebtEntry[] = [],
  today?: string,
): DebtAgreementInstallment[] {
  const totalCents = toPositiveCents(terms.totalAmount);
  const count = terms.installmentCount;
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  const paid = new Set(
    entries.flatMap((entry) =>
      entry.kind === "payment" && entry.installmentNumber !== null ? [entry.installmentNumber] : [],
    ),
  );
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const dueDate = addMonthsToDate(terms.firstDueDate, index);
    const isPaid = paid.has(number);
    return {
      number,
      amount: fromCents(baseCents + (index < remainder ? 1 : 0)),
      dueDate,
      isPaid,
      isOverdue: !isPaid && today !== undefined && dueDate < today,
    };
  });
}

export function summarizeDebt(input: {
  originalAmount: number;
  originalDueDate: string;
  entries: readonly DebtEntry[];
  agreement: DebtAgreementTerms | null;
  today: string;
}) {
  const originalCents = toCents(input.originalAmount);
  const balanceCents = originalCents + sumCents(input.entries);
  const status: DebtStatus = balanceCents <= 0 ? "paid" : input.agreement ? "renegotiated" : "open";
  const installments = input.agreement
    ? getDebtAgreementInstallments(input.agreement, input.entries, input.today)
    : [];
  return {
    status,
    originalAmount: fromCents(originalCents),
    balance: fromCents(Math.max(0, balanceCents)),
    /** Net interest, fines and discounts informed by the creditor, before any agreement. */
    accruedAmount: fromCents(sumCents(input.entries, "balanceUpdate")),
    /** Discount (negative) or increase agreed when renegotiating. */
    agreementAdjustment: fromCents(sumCents(input.entries, "agreement")),
    paidAmount: fromCents(-sumCents(input.entries, "payment")),
    daysOverdue:
      status === "open" ? Math.max(0, daysBetween(input.originalDueDate, input.today)) : 0,
    installments,
    nextInstallment: installments.find((installment) => !installment.isPaid) ?? null,
    overdueInstallmentCount: installments.filter((installment) => installment.isOverdue).length,
  };
}

/** A new debt: the creditor's current balance becomes the first update when it differs. */
export function planDebtOpening(input: {
  originalAmount: number;
  originalDueDate: string;
  currentBalance?: number;
  today: string;
}) {
  const originalCents = toPositiveCents(input.originalAmount);
  assertNotFuture(input.originalDueDate, input.today);
  const balanceCents =
    input.currentBalance === undefined ? originalCents : toPositiveCents(input.currentBalance);
  const differenceCents = balanceCents - originalCents;
  return {
    originalAmount: fromCents(originalCents),
    initialUpdate:
      differenceCents === 0
        ? null
        : ({
            kind: "balanceUpdate",
            amountCents: differenceCents,
            date: input.today,
            installmentNumber: null,
          } satisfies DebtEntry),
  };
}

type LedgerState = {
  originalAmount: number;
  entries: readonly DebtEntry[];
  hasAgreement: boolean;
};

function balanceCentsOf(state: LedgerState) {
  return toCents(state.originalAmount) + sumCents(state.entries);
}

function assertOpenWithoutAgreement(state: LedgerState) {
  if (balanceCentsOf(state) <= 0) throw new DebtError("debt_already_paid");
  if (state.hasAgreement) throw new DebtError("debt_has_agreement");
}

/** The balance the creditor now charges, recorded as the difference on that date. */
export function planDebtBalanceUpdate(
  state: LedgerState,
  input: { balance: number; date: string; today: string },
): DebtEntry {
  assertOpenWithoutAgreement(state);
  assertNotFuture(input.date, input.today);
  const differenceCents = toPositiveCents(input.balance) - balanceCentsOf(state);
  if (differenceCents === 0) throw new DebtError("debt_balance_unchanged");
  return {
    kind: "balanceUpdate",
    amountCents: differenceCents,
    date: input.date,
    installmentNumber: null,
  };
}

/** A partial or full payment of a debt without an agreement. */
export function planDebtPayment(
  state: LedgerState,
  input: { amount: number; date: string; today: string },
): DebtEntry {
  assertOpenWithoutAgreement(state);
  assertNotFuture(input.date, input.today);
  const amountCents = toPositiveCents(input.amount);
  if (amountCents > balanceCentsOf(state)) throw new DebtError("debt_payment_exceeds_balance");
  return { kind: "payment", amountCents: -amountCents, date: input.date, installmentNumber: null };
}

/** Every installment must hold at least one cent. Returns the total in cents. */
function assertValidAgreementTerms(terms: DebtAgreementTerms) {
  if (
    !Number.isInteger(terms.installmentCount) ||
    terms.installmentCount < minimumDebtAgreementInstallments ||
    terms.installmentCount > maximumDebtAgreementInstallments
  )
    throw new DebtError("debt_invalid_agreement");
  const totalCents = toPositiveCents(terms.totalAmount);
  if (totalCents < terms.installmentCount) throw new DebtError("debt_invalid_agreement");
  return totalCents;
}

/** The schedule an agreement would create, or null while its terms are not valid. */
export function previewDebtAgreementInstallments(terms: DebtAgreementTerms) {
  try {
    assertValidAgreementTerms(terms);
  } catch (error) {
    if (error instanceof DebtError) return null;
    throw error;
  }
  return getDebtAgreementInstallments(terms);
}

/** Renegotiation: the balance becomes the agreed total, paid in installments. */
export function planDebtAgreement(
  state: LedgerState,
  input: DebtAgreementTerms & { today: string },
) {
  assertOpenWithoutAgreement(state);
  const totalCents = assertValidAgreementTerms(input);
  const differenceCents = totalCents - balanceCentsOf(state);
  return {
    terms: {
      totalAmount: fromCents(totalCents),
      installmentCount: input.installmentCount,
      firstDueDate: input.firstDueDate,
    },
    entry:
      differenceCents === 0
        ? null
        : ({
            kind: "agreement",
            amountCents: differenceCents,
            date: input.today,
            installmentNumber: null,
          } satisfies DebtEntry),
  };
}

/** Paying an agreement installment moves exactly its amount. */
export function planDebtInstallmentPayment(
  state: LedgerState & { agreement: DebtAgreementTerms | null },
  input: { installmentNumber: number; date: string; today: string },
): DebtEntry {
  if (!state.agreement) throw new DebtError("debt_without_agreement");
  assertNotFuture(input.date, input.today);
  const installment = getDebtAgreementInstallments(state.agreement, state.entries).find(
    (item) => item.number === input.installmentNumber,
  );
  if (!installment) throw new DebtError("debt_installment_not_found");
  if (installment.isPaid) throw new DebtError("debt_installment_already_paid");
  return {
    kind: "payment",
    amountCents: -toCents(installment.amount),
    date: input.date,
    installmentNumber: installment.number,
  };
}

/**
 * Entries are undone newest first, so the ledger never holds a payment larger than the balance
 * it paid. Undoing an agreement adjustment also ends the agreement.
 */
export function planDebtUndo<T extends Pick<DebtEntry, "kind" | "installmentNumber">>(
  entries: readonly T[],
  hasAgreement: boolean,
) {
  const latest = entries.at(-1);
  if (!latest) {
    if (hasAgreement) return { entry: null, endsAgreement: true };
    throw new DebtError("debt_nothing_to_undo");
  }
  // An agreement that matched the balance exactly has no adjustment entry: it is the latest step
  // once no installment was paid after it.
  if (hasAgreement && !entries.some((entry) => entry.installmentNumber !== null)) {
    return latest.kind === "agreement"
      ? { entry: latest, endsAgreement: true }
      : { entry: null, endsAgreement: true };
  }
  return { entry: latest, endsAgreement: latest.kind === "agreement" };
}

/** A payment of a debt already counted as an expense must not be counted again. */
export function getDebtPaymentOrigin(recordedAsExpense: boolean): TransactionOrigin {
  return recordedAsExpense ? "recordedDebtPayment" : "debtPayment";
}

export function getDebtPaymentName(
  debtName: string,
  installment?: { number: number; count: number },
) {
  const name = installment
    ? `Parcela ${installment.number}/${installment.count} · ${debtName.trim()}`
    : `Pagamento de dívida · ${debtName.trim()}`;
  return name.length > transactionNameMaxLength
    ? `${name.slice(0, transactionNameMaxLength - 1).trimEnd()}…`
    : name;
}
