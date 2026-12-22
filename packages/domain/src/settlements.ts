import type { CategoryType } from "./categories";
import { fromCents, toCents } from "./money";
import {
  allocateAmountProportionally,
  getPeriodFromDate,
  type PaymentMethod,
  type TransactionOrigin,
  type TransactionType,
  truncateTransactionName,
} from "./transactions";

export type SettlementAllocation = {
  personId: string;
  amount: string;
  role?: "admin" | "external";
};
export type OccurrenceOverride = {
  frozenDueDate?: string | null;
  dueDateRuleExcluded?: boolean | null;
  dueDateAdjustment?: import("./due-date-rules").DueDateAdjustmentDetails | null;
  isSettled: boolean;
  amount?: string | null;
  settledDate?: string | null;
  accountId?: string | null;
  allocations?: SettlementAllocation[] | null;
  /** Interest and fines recorded apart when the occurrence was paid. */
  lateChargeAmount?: string | number | null;
};
export type SettlementAwareRule = import("./recurring-expenses").DatedRecurringRule & {
  occurrenceOverrides?: Record<string, OccurrenceOverride>;
  allocationPersonId?: string;
};
export class SettlementError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
export function planSettlement(input: {
  expectedAmount: string | number;
  amount?: number;
  date: string;
  today: string;
  allocations: Array<{ personId: string; amount: string | number; role?: "admin" | "external" }>;
}) {
  if (input.date > input.today) throw new SettlementError("SETTLEMENT_DATE_FUTURE");
  const absolute = input.amount ?? Math.abs(Number(input.expectedAmount));
  if (
    !Number.isFinite(absolute) ||
    absolute < 0.01 ||
    Math.abs(absolute * 100 - Math.round(absolute * 100)) > 0.00001 ||
    absolute > 999_999_999.99
  )
    throw new SettlementError("INVALID_SETTLEMENT_AMOUNT");
  const sign = Number(input.expectedAmount) < 0 ? -1 : 1;
  if (!input.allocations.length) throw new SettlementError("INVALID_SETTLEMENT_ALLOCATION");
  let amounts: number[];
  try {
    amounts =
      input.allocations.length === 1
        ? [absolute]
        : allocateAmountProportionally(
            absolute,
            input.allocations.map((share) => Math.abs(Number(share.amount))),
          );
  } catch (error) {
    if (error instanceof RangeError) throw new SettlementError("INVALID_SETTLEMENT_ALLOCATION");
    throw error;
  }
  return {
    amount: ((sign * Math.round(absolute * 100)) / 100).toFixed(2),
    settledDate: input.date,
    allocations: input.allocations.map((share, index) => ({
      personId: share.personId,
      role: share.role,
      amount: (sign * amounts[index]).toFixed(2),
    })),
  };
}
export function getOccurrenceAmount(
  rule: SettlementAwareRule,
  date: string,
  expected: string | number,
  personId = rule.allocationPersonId,
) {
  const state = rule.occurrenceOverrides?.[date];
  if (!state?.isSettled || state.amount == null) return Number(expected);
  if (personId && state.allocations?.length) {
    const allocation = state.allocations.find((share) =>
      personId === "admin" ? share.role === "admin" : share.personId === personId,
    );
    return allocation ? Number(allocation.amount) : 0;
  }
  return Number(state.amount);
}

/**
 * Whether a recurring occurrence already counts as recorded. On a card it does from its purchase
 * date on, because the invoice is what gets paid; anywhere else, once it is confirmed.
 */
export function isOccurrencePosted(
  rule: Pick<SettlementAwareRule, "occurrenceOverrides"> & {
    paymentMethod: PaymentMethod;
    isSettled?: boolean | null;
  },
  purchaseDate: string,
  today: string,
) {
  if (rule.paymentMethod === "credit_card") return purchaseDate <= today;
  return (rule.occurrenceOverrides?.[purchaseDate]?.isSettled ?? rule.isSettled) === true;
}

/**
 * Whether an occurrence belongs to an account left out of the total balance. A confirmed
 * occurrence follows the account it was settled on, which may differ from the series account.
 */
export function isOccurrenceAccountHidden(
  rule: { excludeFromBalance?: boolean; occurrenceAccountExclusions?: Record<string, boolean> },
  purchaseDate: string,
) {
  return rule.occurrenceAccountExclusions?.[purchaseDate] ?? rule.excludeFromBalance ?? false;
}

/** Prefix of the expense that records interest and fines paid together with a bill. */
export const lateChargeNamePrefix = "Juros e multa";
const maximumMoneyAmount = 999_999_999.99;

export type LateChargeSource = {
  type: TransactionType;
  origin: TransactionOrigin;
  paymentMethod: PaymentMethod | null;
  cardId: string | null;
};

/**
 * Only a bill paid from an account carries charges: an income, a transfer, a card purchase (its
 * charges arrive on the next invoice) or a generated entry never does.
 */
export function canReceiveLateCharge(source: LateChargeSource) {
  return (
    source.type === "expense" &&
    source.origin === "regular" &&
    source.paymentMethod !== null &&
    source.paymentMethod !== "credit_card" &&
    source.cardId === null
  );
}

/**
 * Interest and fines paid on top of a bill become their own expense, on the payment date and in
 * its month, so the bill keeps its own amount and category in budgets and reports.
 */
export function planLateCharge(input: {
  source: LateChargeSource & { name: string };
  amount: number;
  settledDate: string;
  category: { type: CategoryType; isSystem: boolean } | null;
}) {
  if (!canReceiveLateCharge(input.source)) throw new SettlementError("LATE_CHARGE_UNSUPPORTED");
  if (
    !Number.isFinite(input.amount) ||
    input.amount < 0.01 ||
    Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.00001 ||
    input.amount > maximumMoneyAmount
  )
    throw new SettlementError("INVALID_LATE_CHARGE_AMOUNT");
  if (input.category?.type !== "expense" || input.category.isSystem)
    throw new SettlementError("LATE_CHARGE_CATEGORY_INVALID");
  return {
    amount: (-Math.round(input.amount * 100) / 100).toFixed(2),
    name: truncateTransactionName(`${lateChargeNamePrefix} · ${input.source.name.trim()}`),
    purchaseDate: input.settledDate,
    period: getPeriodFromDate(input.settledDate),
  };
}

/** Whole days between the due date and the payment; zero when paid on time or without a due date. */
export function getDaysPaidLate(dueDate: string | null, settledDate: string) {
  if (!dueDate || settledDate <= dueDate) return 0;
  return Math.round(
    (Date.parse(`${settledDate}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000,
  );
}

/** What leaves the account when a bill is paid with interest and fines recorded apart. */
export function getAmountPaidWithLateCharge(amount: number, lateCharge: number) {
  const charge = Number.isFinite(lateCharge) && lateCharge > 0 ? lateCharge : 0;
  return fromCents(Math.abs(toCents(amount)) + toCents(charge));
}
