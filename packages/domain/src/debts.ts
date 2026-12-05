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
/** Installment number reserved for an agreement's optional down payment. */
export const debtAgreementDownPaymentNumber = 0;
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
  "debt_invalid_down_payment",
  "debt_agreement_total_mismatch",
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

export type DebtAgreementScheduleItem = {
  number: number;
  amount: number;
  dueDate: string;
};

export type DebtAgreementTerms = {
  totalAmount: number;
  installmentCount: number;
  firstDueDate: string;
  downPaymentAmount?: number;
  downPaymentDueDate?: string;
  installments?: readonly DebtAgreementScheduleItem[];
};

export type DebtAgreementInstallment = {
  number: number;
  isDownPayment: boolean;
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

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function assertIsoDate(date: string, code: DebtErrorCode = "debt_invalid_agreement") {
  if (!isoDatePattern.test(date)) throw new DebtError(code);
}

/** Splits `totalCents` evenly across `count` items, placing remainder cents on the first ones. */
function splitCentsEvenly(totalCents: number, count: number): number[] {
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  return Array.from({ length: count }, (_, index) => baseCents + (index < remainder ? 1 : 0));
}

/**
 * Builds and validates the payment schedule of an agreement:
 * - custom schedule (`1..installmentCount`, or `0..installmentCount` when a down payment is included);
 * - optional down payment (`number: 0`) plus `installmentCount` evenly split monthly installments (`1..N`);
 * - or an even split across `1..installmentCount`.
 */
export function buildDebtAgreementSchedule(terms: DebtAgreementTerms): DebtAgreementScheduleItem[] {
  const totalCents = assertValidAgreementTerms(terms);
  const count = terms.installmentCount;

  if (terms.installments && terms.installments.length > 0) {
    const sorted = [...terms.installments].sort((left, right) => left.number - right.number);
    const hasDownPayment = sorted[0]?.number === debtAgreementDownPaymentNumber;
    const expectedLength = hasDownPayment ? count + 1 : count;
    if (sorted.length !== expectedLength) throw new DebtError("debt_invalid_agreement");
    let sum = 0;
    const schedule = sorted.map((item, index) => {
      const expectedNumber = hasDownPayment ? index : index + 1;
      if (item.number !== expectedNumber) throw new DebtError("debt_invalid_agreement");
      assertIsoDate(item.dueDate);
      const amountCents = toPositiveCents(item.amount);
      sum += amountCents;
      return { number: item.number, amount: fromCents(amountCents), dueDate: item.dueDate };
    });
    if (sum !== totalCents) throw new DebtError("debt_agreement_total_mismatch");
    if (hasDownPayment && schedule[1] && schedule[0].dueDate > schedule[1].dueDate) {
      throw new DebtError("debt_invalid_down_payment");
    }
    return schedule;
  }

  assertIsoDate(terms.firstDueDate);

  if (terms.downPaymentAmount !== undefined) {
    let downPaymentCents: number;
    try {
      downPaymentCents = toPositiveCents(terms.downPaymentAmount);
    } catch {
      throw new DebtError("debt_invalid_down_payment");
    }
    const downPaymentDueDate = terms.downPaymentDueDate ?? terms.firstDueDate;
    assertIsoDate(downPaymentDueDate, "debt_invalid_down_payment");
    if (downPaymentDueDate > terms.firstDueDate) throw new DebtError("debt_invalid_down_payment");
    const remainingCents = totalCents - downPaymentCents;
    if (remainingCents < count) throw new DebtError("debt_invalid_down_payment");
    const remainingSplits = splitCentsEvenly(remainingCents, count);
    return [
      {
        number: debtAgreementDownPaymentNumber,
        amount: fromCents(downPaymentCents),
        dueDate: downPaymentDueDate,
      },
      ...remainingSplits.map((amountCents, index) => ({
        number: index + 1,
        amount: fromCents(amountCents),
        dueDate: addMonthsToDate(terms.firstDueDate, index),
      })),
    ];
  }

  if (terms.downPaymentDueDate !== undefined) throw new DebtError("debt_invalid_down_payment");

  return splitCentsEvenly(totalCents, count).map((amountCents, index) => ({
    number: index + 1,
    amount: fromCents(amountCents),
    dueDate: addMonthsToDate(terms.firstDueDate, index),
  }));
}

/** Installments of an agreement, using persisted terms when present or computing an even split. */
export function getDebtAgreementInstallments(
  terms: DebtAgreementTerms,
  entries: readonly DebtEntry[] = [],
  today?: string,
): DebtAgreementInstallment[] {
  const schedule = buildDebtAgreementSchedule(terms);
  const paid = new Set(
    entries.flatMap((entry) =>
      entry.kind === "payment" && entry.installmentNumber !== null ? [entry.installmentNumber] : [],
    ),
  );
  return schedule.map((item) => {
    const isPaid = paid.has(item.number);
    return {
      number: item.number,
      isDownPayment: item.number === debtAgreementDownPaymentNumber,
      amount: item.amount,
      dueDate: item.dueDate,
      isPaid,
      isOverdue: !isPaid && today !== undefined && item.dueDate < today,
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
  const paidCents = -sumCents(input.entries, "payment");
  return {
    status,
    originalAmount: fromCents(originalCents),
    balance: fromCents(Math.max(0, balanceCents)),
    /** Net interest, fines and discounts informed by the creditor, before any agreement. */
    accruedAmount: fromCents(sumCents(input.entries, "balanceUpdate")),
    /** Discount (negative) or increase agreed when renegotiating. */
    agreementAdjustment: fromCents(sumCents(input.entries, "agreement")),
    paidAmount: fromCents(paidCents === 0 ? 0 : paidCents),
    daysOverdue:
      status === "open" ? Math.max(0, daysBetween(input.originalDueDate, input.today)) : 0,
    installments,
    nextInstallment:
      installments
        .filter((installment) => !installment.isPaid)
        .sort(
          (left, right) => left.dueDate.localeCompare(right.dueDate) || left.number - right.number,
        )[0] ?? null,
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
    return getDebtAgreementInstallments(terms);
  } catch (error) {
    if (error instanceof DebtError) return null;
    throw error;
  }
}

/** Renegotiation: the balance becomes the agreed total, paid in installments. */
export function planDebtAgreement(
  state: LedgerState,
  input: DebtAgreementTerms & { today: string },
) {
  assertOpenWithoutAgreement(state);
  const totalCents = assertValidAgreementTerms(input);
  const installments = buildDebtAgreementSchedule(input);
  const differenceCents = totalCents - balanceCentsOf(state);
  return {
    terms: {
      totalAmount: fromCents(totalCents),
      installmentCount: input.installmentCount,
      firstDueDate: installments.find((item) => item.number === 1)?.dueDate ?? input.firstDueDate,
      installments,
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

/**
 * Updates amounts and/or due dates of unpaid agreement installments while keeping paid
 * installments immutable and preserving the exact agreement total.
 */
export function planDebtAgreementInstallmentsUpdate(
  state: LedgerState & { agreement: DebtAgreementTerms | null },
  input: { installments: readonly DebtAgreementScheduleItem[] },
) {
  if (!state.agreement) throw new DebtError("debt_without_agreement");
  if (balanceCentsOf(state) <= 0) throw new DebtError("debt_already_paid");
  if (input.installments.length === 0) throw new DebtError("debt_invalid_agreement");

  const current = getDebtAgreementInstallments(state.agreement, state.entries);
  const byNumber = new Map(current.map((item) => [item.number, item]));
  const patches = new Map<number, DebtAgreementScheduleItem>();

  for (const patch of input.installments) {
    if (patches.has(patch.number)) throw new DebtError("debt_invalid_agreement");
    const existing = byNumber.get(patch.number);
    if (!existing) throw new DebtError("debt_installment_not_found");
    assertIsoDate(patch.dueDate);
    const amountCents = toPositiveCents(patch.amount);
    if (existing.isPaid) {
      if (amountCents !== toCents(existing.amount) || patch.dueDate !== existing.dueDate) {
        throw new DebtError("debt_installment_already_paid");
      }
    }
    patches.set(patch.number, {
      number: patch.number,
      amount: fromCents(amountCents),
      dueDate: patch.dueDate,
    });
  }

  const nextSchedule = current.map((item) => {
    const patch = patches.get(item.number);
    return patch ?? { number: item.number, amount: item.amount, dueDate: item.dueDate };
  });

  const totalCents = toCents(state.agreement.totalAmount);
  const nextSumCents = nextSchedule.reduce((sum, item) => sum + toCents(item.amount), 0);
  if (nextSumCents !== totalCents) throw new DebtError("debt_agreement_total_mismatch");
  const downPayment = nextSchedule.find((item) => item.number === debtAgreementDownPaymentNumber);
  const firstInstallment = nextSchedule.find((item) => item.number === 1);
  if (downPayment && firstInstallment && downPayment.dueDate > firstInstallment.dueDate) {
    throw new DebtError("debt_invalid_down_payment");
  }

  return {
    firstDueDate:
      nextSchedule.find((item) => item.number === 1)?.dueDate ?? state.agreement.firstDueDate,
    installments: nextSchedule,
  };
}

/**
 * Splits the difference from `targetTotalAmount` evenly across unlocked unpaid installments.
 * Returns null when no unlocked installment can hold at least one cent.
 */
export function redistributePendingDebtInstallments(
  installments: readonly DebtAgreementScheduleItem[],
  targetTotalAmount: number,
  lockedNumbers: ReadonlySet<number>,
): DebtAgreementScheduleItem[] | null {
  let targetCents: number;
  try {
    targetCents = toPositiveCents(targetTotalAmount);
  } catch {
    return null;
  }

  let lockedCents = 0;
  const unlockedIndices: number[] = [];
  for (const [index, item] of installments.entries()) {
    if (lockedNumbers.has(item.number)) {
      try {
        lockedCents += toPositiveCents(item.amount);
      } catch {
        return null;
      }
    } else {
      unlockedIndices.push(index);
    }
  }

  if (unlockedIndices.length === 0) return null;
  const remainingCents = targetCents - lockedCents;
  if (remainingCents < unlockedIndices.length) return null;

  const splits = splitCentsEvenly(remainingCents, unlockedIndices.length);
  const result = installments.map((item) => ({ ...item }));
  for (const [splitIndex, itemIndex] of unlockedIndices.entries()) {
    const target = result[itemIndex];
    const cents = splits[splitIndex];
    if (target && cents !== undefined) target.amount = fromCents(cents);
  }
  return result;
}

/** Sums installment amounts in cents and reports the signed difference from `targetTotalAmount`. */
export function summarizeDebtAgreementSchedule(
  installments: ReadonlyArray<{ amount: number }>,
  targetTotalAmount: number,
) {
  const sumCents = installments.reduce((total, item) => {
    if (!Number.isFinite(item.amount) || item.amount <= 0) return total;
    return total + toCents(item.amount);
  }, 0);
  const differenceCents = sumCents - toCents(targetTotalAmount);
  return {
    totalAmount: fromCents(sumCents),
    differenceAmount: fromCents(differenceCents),
    matchesTarget: differenceCents === 0,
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
  installment?: { number: number; count: number; isDownPayment?: boolean },
) {
  const name = installment
    ? installment.isDownPayment || installment.number === debtAgreementDownPaymentNumber
      ? `Entrada · ${debtName.trim()}`
      : `Parcela ${installment.number}/${installment.count} · ${debtName.trim()}`
    : `Pagamento de dívida · ${debtName.trim()}`;
  return name.length > transactionNameMaxLength
    ? `${name.slice(0, transactionNameMaxLength - 1).trimEnd()}…`
    : name;
}
