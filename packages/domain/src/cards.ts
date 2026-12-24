import { type DueDateRuleVersion, resolveDueDate } from "./due-date-rules";
import { fromCents, toCents } from "./money";
export const cardBrands = ["visa", "mastercard", "elo", "amex", "hipercard", "other"] as const;
export const cardStatuses = ["active", "inactive"] as const;

export type CardBrand = (typeof cardBrands)[number];
export type CardStatus = (typeof cardStatuses)[number];
export const cardInvoiceStatuses = ["open", "closed", "overdue", "paid"] as const;
export type CardInvoiceStatus = (typeof cardInvoiceStatuses)[number];
export const cardClosingRuleTypes = ["fixedDay", "daysBeforeDue"] as const;
export type CardClosingRuleType = (typeof cardClosingRuleTypes)[number];
export const cardClosingOffsetModes = ["calendarDays", "weekdays"] as const;
export type CardClosingOffsetMode = (typeof cardClosingOffsetModes)[number];
export const cardCycleComparisonTrends = ["above", "below", "equal"] as const;
export type CardCycleComparisonTrend = (typeof cardCycleComparisonTrends)[number];

export type CardClosingRule = (
  | { type: "fixedDay"; closingDay: number }
  | { type: "daysBeforeDue"; days: number; mode: CardClosingOffsetMode }
) & { closingDayPurchasesNextInvoice?: boolean };

export function resolveCardClosingRule(input: {
  closingRuleType: CardClosingRuleType;
  closingDay: number | null;
  closingOffsetDays: number | null;
  closingOffsetMode: CardClosingOffsetMode | null;
  closingDayPurchasesNextInvoice: boolean;
}): CardClosingRule {
  return input.closingRuleType === "daysBeforeDue"
    ? {
        type: "daysBeforeDue",
        closingDayPurchasesNextInvoice: input.closingDayPurchasesNextInvoice,
        days: input.closingOffsetDays ?? 1,
        mode: input.closingOffsetMode ?? "calendarDays",
      }
    : {
        type: "fixedDay",
        closingDay: input.closingDay ?? 1,
        closingDayPurchasesNextInvoice: input.closingDayPurchasesNextInvoice,
      };
}

export type CardInvoiceMovement = {
  period: string;
  amount: number;
};

export function calculateCardInvoiceHistory(movements: CardInvoiceMovement[], periods: string[]) {
  const centsByPeriod = sumInvoiceCentsByPeriod(movements);
  return periods.map((period) => ({
    period,
    amount: fromCents(Math.max(0, centsByPeriod.get(period) ?? 0)),
  }));
}

/** Custom invoice dates may stretch a cycle; the daily series never goes beyond this. */
const maximumCardCycleDays = 366;

export function calculateCardCycleSpending(input: {
  previousClosingDate: string;
  closingDate: string;
  movements: { purchaseDate: string; amount: number }[];
}) {
  const start = new Date(`${input.previousClosingDate}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1);
  // Older purchases of an overlong cycle count in the opening amount, so the total is kept.
  const earliestStart = new Date(`${input.closingDate}T12:00:00Z`);
  earliestStart.setUTCDate(earliestStart.getUTCDate() - maximumCardCycleDays + 1);
  if (start < earliestStart) start.setTime(earliestStart.getTime());
  const startDate = toDateString(start);
  const centsByDate = new Map<string, number>();
  let openingCents = 0;
  for (const movement of input.movements) {
    if (movement.purchaseDate < startDate || movement.purchaseDate > input.closingDate) {
      openingCents -= toCents(movement.amount);
      continue;
    }
    centsByDate.set(
      movement.purchaseDate,
      (centsByDate.get(movement.purchaseDate) ?? 0) - toCents(movement.amount),
    );
  }

  const daily: { date: string; amount: number; cumulativeAmount: number }[] = [];
  let cumulativeCents = openingCents;
  for (
    const date = start;
    toDateString(date) <= input.closingDate;
    date.setUTCDate(date.getUTCDate() + 1)
  ) {
    const dateString = toDateString(date);
    const amountCents = centsByDate.get(dateString) ?? 0;
    cumulativeCents += amountCents;
    daily.push({
      date: dateString,
      amount: fromCents(amountCents),
      cumulativeAmount: fromCents(cumulativeCents),
    });
  }
  let peakDay: { date: string; amount: number } | null = null;
  for (const entry of daily) {
    const amountCents = toCents(entry.amount);
    if (amountCents <= 0) continue;
    if (!peakDay || amountCents > toCents(peakDay.amount)) {
      peakDay = { date: entry.date, amount: entry.amount };
    }
  }
  return {
    startDate,
    endDate: input.closingDate,
    openingAmount: fromCents(openingCents),
    totalAmount: fromCents(cumulativeCents),
    peakDay,
    daily,
  };
}

export type CardCycleSpending = ReturnType<typeof calculateCardCycleSpending>;

/**
 * Compares the current cycle with the previous one at the same position of the cycle (day N
 * against day N), since cycles differ in length. Running totals include the invoice's opening
 * amount, so both sides reflect what each invoice had accumulated. A closed cycle compares its
 * final total; a cycle that has not started yet, or a previous cycle without spending, has no
 * comparison.
 */
export function compareCardCycleSpending(input: {
  current: CardCycleSpending;
  previous: CardCycleSpending;
  today: string;
}) {
  const { current, previous } = input;
  const previousAt = (index: number) =>
    previous.daily[Math.min(index, previous.daily.length - 1)]?.cumulativeAmount ??
    previous.openingAmount;
  const previousHasSpending =
    previous.openingAmount !== 0 || previous.daily.some((entry) => entry.amount !== 0);
  const daily = current.daily.map((entry, index) => ({
    ...entry,
    previousCumulativeAmount: previousHasSpending ? previousAt(index) : null,
  }));
  const isClosed = input.today > current.endDate;
  const referenceIndex = isClosed
    ? current.daily.length - 1
    : current.daily.findIndex((entry) => entry.date === input.today);
  const reference = current.daily[referenceIndex];

  if (!previousHasSpending || !reference) {
    return { daily, comparison: null };
  }

  const previousAmount = isClosed ? previous.totalAmount : previousAt(referenceIndex);
  const differenceCents = toCents(reference.cumulativeAmount) - toCents(previousAmount);
  const trend: CardCycleComparisonTrend =
    differenceCents > 0 ? "above" : differenceCents < 0 ? "below" : "equal";
  return {
    daily,
    comparison: {
      isClosed,
      dayOfCycle: referenceIndex + 1,
      currentAmount: reference.cumulativeAmount,
      previousAmount,
      differenceAmount: fromCents(Math.abs(differenceCents)),
      trend,
    },
  };
}

type CardCycleInput = Parameters<typeof calculateCardCycleSpending>[0];

/**
 * Splits both cycles by the person each movement belongs to and compares every person's share
 * with the same rule as the whole invoice. A purchase split between people counts for each of
 * them by their share, not wholly for its owner. Lists whoever has a movement in either cycle, in
 * the order they first appear; a person without spending in the previous cycle has no comparison.
 */
export function compareCardCycleSpendingByPerson(input: {
  current: Omit<CardCycleInput, "movements"> & { movements: CardCyclePersonMovement[] };
  previous: Omit<CardCycleInput, "movements"> & { movements: CardCyclePersonMovement[] };
  today: string;
}) {
  const current = { ...input.current, movements: toPersonMovements(input.current.movements) };
  const previous = { ...input.previous, movements: toPersonMovements(input.previous.movements) };
  const personIds = new Set(
    [...current.movements, ...previous.movements].map((movement) => movement.personId),
  );
  return [...personIds].map((personId) => {
    const ofPerson = (cycle: typeof current) => ({
      ...cycle,
      movements: cycle.movements.filter((movement) => movement.personId === personId),
    });
    const currentSpending = calculateCardCycleSpending(ofPerson(current));
    const { daily, comparison } = compareCardCycleSpending({
      current: currentSpending,
      previous: calculateCardCycleSpending(ofPerson(previous)),
      today: input.today,
    });
    return {
      personId,
      openingAmount: currentSpending.openingAmount,
      totalAmount: currentSpending.totalAmount,
      peakDay: currentSpending.peakDay,
      comparison,
      daily,
    };
  });
}

function toPersonMovements(movements: CardCyclePersonMovement[]) {
  return movements.flatMap((movement) =>
    movement.shares?.length
      ? movement.shares.map((share) => ({
          personId: share.personId,
          purchaseDate: movement.purchaseDate,
          amount: share.amount,
        }))
      : [
          {
            personId: movement.personId,
            purchaseDate: movement.purchaseDate,
            amount: movement.amount,
          },
        ],
  );
}

export type CardCyclePersonMovement = CardCycleInput["movements"][number] & {
  personId: string;
  /** Each person's part of a purchase split between people; absent when one person owns it all. */
  shares?: { personId: string; amount: number }[] | null;
};

export type CardInvoiceSummary = {
  period: string;
  amount: number;
  /** Part of the purchases covered by the credit of earlier invoices, already out of `amount`. */
  carriedCredit: number;
  paidAmount: number;
  remainingAmount: number;
  status: CardInvoiceStatus;
  closingDate: string;
  dueDate: string;
  originalDueDate?: string;

  dueDateExceptionEditable?: boolean;
  dueDateAdjustment?: import("./due-date-rules").DueDateAdjustmentDetails | null;
  dueDateRuleExcluded?: boolean;
  totalLimit: number;
  usedLimit: number;
  availableLimit: number;
  usagePercentage: number;
};

export type CardCreateDraft = {
  userId: string;
  accountId: string;
  name: string;
  brand: CardBrand;
  closingDayPurchasesNextInvoice: boolean;
  status: CardStatus;
  closingDay: number | null;
  closingRuleType: CardClosingRuleType;
  closingOffsetDays: number | null;
  closingOffsetMode: CardClosingOffsetMode | null;
  dueDay: number;
  limit: string;
  logo: string | null;
  note: string | null;
};

type CreateCardDraftInput = Omit<CardCreateDraft, "limit"> & { limit: number };

export function createCardDraft(input: CreateCardDraftInput): CardCreateDraft {
  return {
    ...input,
    name: input.name.trim(),
    logo: input.logo?.trim() || null,
    note: input.note?.trim() || null,
    limit: input.limit.toFixed(2),
  };
}

export function calculateCardInvoiceSummary(input: {
  period: string;
  limit: number;
  closingDay: number | null;
  closingRule?: CardClosingRule;
  dueDay: number;
  today: string;
  paymentStatus: "pending" | "paid";
  movements: CardInvoiceMovement[];
  payments?: CardInvoiceMovement[];
  paidPeriods: string[];
  persistedClosingDate?: string | null;
  persistedDueDate?: string | null;
  persistedOriginalDueDate?: string | null;
  persistedDueDateAdjustment?: import("./due-date-rules").DueDateAdjustmentDetails | null;
  dueDateRuleExcluded?: boolean;
  cardId?: string;
  /** Credits received from earlier invoices; see `carryInvoiceCredits`. */
  credits?: CardInvoiceMovement[];
  dueDateRuleVersions?: DueDateRuleVersion[];
  datesCustomized?: boolean;
  hasPayments?: boolean;
}): CardInvoiceSummary {
  const purchaseCents = sumInvoiceCentsByPeriod(input.movements).get(input.period) ?? 0;
  const movements = [...input.movements, ...(input.credits ?? [])];
  const invoiceCentsByPeriod = sumInvoiceCentsByPeriod(movements);
  const paymentCentsByPeriod = sumPaidCentsByPeriod(input.payments ?? []);

  const amountCents = Math.max(0, invoiceCentsByPeriod.get(input.period) ?? 0);
  const paidAmountCents = paymentCentsByPeriod.get(input.period) ?? 0;
  const paymentStatus = isInvoiceCovered(amountCents, paidAmountCents)
    ? "paid"
    : input.paymentStatus;
  const remainingAmountCents =
    paymentStatus === "paid" ? 0 : Math.max(0, amountCents - paidAmountCents);
  const usedLimitCents = toCents(calculateUsedCardLimit({ ...input, movements }));
  const limitCents = toCents(input.limit);
  const availableLimitCents = Math.max(0, limitCents - usedLimitCents);
  const calculatedDates = getInvoiceDates({
    period: input.period,
    closingDay: input.closingDay,
    closingRule: input.closingRule,
    dueDay: input.dueDay,
  });
  const persistedDates =
    input.persistedClosingDate && input.persistedDueDate
      ? { closingDate: input.persistedClosingDate, dueDate: input.persistedDueDate }
      : null;
  const shouldPreservePersistedDates =
    persistedDates !== null &&
    (input.datesCustomized === true ||
      input.paymentStatus === "paid" ||
      input.hasPayments === true);
  const closingDate = shouldPreservePersistedDates
    ? persistedDates.closingDate
    : calculatedDates.closingDate;
  const resolution = resolveDueDate(
    {
      target: "invoice",
      cardId: input.cardId,
      dueDate: shouldPreservePersistedDates
        ? (input.persistedOriginalDueDate ?? persistedDates.dueDate)
        : calculatedDates.dueDate,
      frozenDueDate: shouldPreservePersistedDates ? persistedDates.dueDate : null,
      frozenAdjustment: input.persistedDueDateAdjustment,
      excluded: input.dueDateRuleExcluded,
    },
    input.dueDateRuleVersions ?? [],
  );
  const dueDate = resolution.dueDate as string;

  return {
    period: input.period,
    amount: fromCents(amountCents),
    carriedCredit: fromCents(Math.max(0, purchaseCents) - amountCents),
    paidAmount: fromCents(paidAmountCents),
    remainingAmount: fromCents(remainingAmountCents),
    status: resolveInvoiceStatus({
      amountCents,
      paymentStatus,
      today: input.today,
      closingDate,
      dueDate,
    }),
    closingDate,
    dueDate,
    originalDueDate: resolution.originalDueDate as string,

    dueDateExceptionEditable: resolution.dueDateExceptionEditable,
    dueDateAdjustment: resolution.dueDateAdjustment,
    dueDateRuleExcluded: input.dueDateRuleExcluded ?? false,
    totalLimit: fromCents(limitCents),
    usedLimit: fromCents(usedLimitCents),
    availableLimit: fromCents(availableLimitCents),
    usagePercentage: limitCents > 0 ? Math.round((usedLimitCents / limitCents) * 10_000) / 100 : 0,
  };
}

export type CardInvoiceCredit = CardInvoiceMovement & { personId: string };

/**
 * An invoice whose refunds exceed its purchases owes nothing, and the difference reduces the next
 * invoice, as the bank does. The credits come back as movements of the invoices that receive them.
 *
 * Payments mark what is already settled: an invoice takes at most what was left to pay and ends
 * the chain, so an old credit never reopens a paid invoice nor shows up in a later one.
 * `usedPeriods` lists the credit invoices that a paid invoice has settled. `coveredPeriods` lists
 * the unpaid invoices that owe nothing because of a credit, settled or not.
 */
export function carryInvoiceCredits(input: {
  movements: (CardInvoiceMovement & { personId: string })[];
  payments: CardInvoiceMovement[];
  paidPeriods: string[];
  throughPeriod: string;
}): { credits: CardInvoiceCredit[]; usedPeriods: string[]; coveredPeriods: string[] } {
  const paidPeriods = new Set(input.paidPeriods);
  const paidCentsByPeriod = sumPaidCentsByPeriod(input.payments);
  const owedByPeriod = new Map<string, Map<string, number>>();
  for (const movement of input.movements) {
    const owed = owedByPeriod.get(movement.period) ?? new Map<string, number>();
    owed.set(movement.personId, (owed.get(movement.personId) ?? 0) - toCents(movement.amount));
    owedByPeriod.set(movement.period, owed);
  }
  const periods = [
    ...new Set([...owedByPeriod.keys(), ...paidCentsByPeriod.keys(), input.throughPeriod]),
  ]
    .filter((period) => period <= input.throughPeriod)
    .sort();

  const credits: CardInvoiceCredit[] = [];
  const usedPeriods: string[] = [];
  const coveredPeriods: string[] = [];
  let carried = new Map<string, number>();
  let creditPeriods: string[] = [];
  const receive = (period: string, centsByPerson: Map<string, number>) => {
    for (const [personId, cents] of centsByPerson) {
      credits.push({ period, personId, amount: fromCents(cents) });
    }
  };

  for (const period of periods) {
    const owedByPerson = new Map(owedByPeriod.get(period));
    const paidCents = paidCentsByPeriod.get(period) ?? 0;
    if (paidCents > 0 || paidPeriods.has(period)) {
      const leftToPay = paidCents > 0 ? Math.max(0, sumCents(owedByPerson) - paidCents) : 0;
      receive(period, limitCredit(carried, leftToPay));
      if (paidPeriods.has(period) || leftToPay <= sumCents(carried)) {
        usedPeriods.push(...creditPeriods);
      }
      carried = new Map();
      creditPeriods = [];
      continue;
    }

    receive(period, carried);
    const purchaseCents = sumCents(owedByPerson);
    if (purchaseCents > 0 && purchaseCents <= sumCents(carried)) coveredPeriods.push(period);
    for (const [personId, cents] of carried) {
      owedByPerson.set(personId, (owedByPerson.get(personId) ?? 0) - cents);
    }
    const creditCents = Math.max(0, -sumCents(owedByPerson));
    carried = limitCredit(
      new Map(
        [...owedByPerson]
          .filter(([, cents]) => cents < 0)
          .map(([personId, cents]) => [personId, -cents]),
      ),
      creditCents,
    );
    creditPeriods = creditCents > 0 ? [...creditPeriods, period] : [];
  }
  return { credits, usedPeriods, coveredPeriods };
}

/** First invoice whose refunds exceed its purchases, or null when no credit can be carried. */
export function findFirstCreditPeriod(movements: CardInvoiceMovement[]) {
  const periods = [...sumInvoiceCentsByPeriod(movements)]
    .filter(([, cents]) => cents < 0)
    .map(([period]) => period);
  return periods.sort()[0] ?? null;
}

/** Reduces people's credits to a total, taking first from who has the most. */
function limitCredit(centsByPerson: Map<string, number>, totalCents: number) {
  let excessCents = sumCents(centsByPerson) - totalCents;
  const limited = new Map<string, number>();
  for (const [personId, cents] of [...centsByPerson].sort(
    ([leftId, left], [rightId, right]) => right - left || leftId.localeCompare(rightId),
  )) {
    const taken = Math.min(Math.max(0, excessCents), cents);
    excessCents -= taken;
    if (cents > taken) limited.set(personId, cents - taken);
  }
  return limited;
}

function sumCents(centsByPerson: Map<string, number>) {
  return [...centsByPerson.values()].reduce((total, cents) => total + cents, 0);
}

/** Periods whose payments already cover the invoice, as when a refund comes after a payment. */
export function listCoveredInvoicePeriods(input: {
  movements: CardInvoiceMovement[];
  payments: CardInvoiceMovement[];
}) {
  const invoiceCentsByPeriod = sumInvoiceCentsByPeriod(input.movements);
  const paidCentsByPeriod = sumPaidCentsByPeriod(input.payments);
  return [...paidCentsByPeriod]
    .filter(([period, paidCents]) =>
      isInvoiceCovered(invoiceCentsByPeriod.get(period) ?? 0, paidCents),
    )
    .map(([period]) => period);
}

function isInvoiceCovered(amountCents: number, paidCents: number) {
  return paidCents > 0 && paidCents >= amountCents;
}

function sumPaidCentsByPeriod(payments: CardInvoiceMovement[]) {
  const centsByPeriod = new Map<string, number>();
  for (const payment of payments) {
    centsByPeriod.set(
      payment.period,
      (centsByPeriod.get(payment.period) ?? 0) + toCents(payment.amount),
    );
  }
  return centsByPeriod;
}

/** Adds up what is still owed on each unpaid invoice, so partial payments free the limit. */
export function calculateUsedCardLimit(input: {
  movements: CardInvoiceMovement[];
  payments?: CardInvoiceMovement[];
  paidPeriods: string[];
}) {
  const paidPeriods = new Set(input.paidPeriods);
  const paidCentsByPeriod = sumPaidCentsByPeriod(input.payments ?? []);
  let usedCents = 0;
  for (const [period, amountCents] of sumInvoiceCentsByPeriod(input.movements)) {
    if (paidPeriods.has(period)) continue;
    usedCents += Math.max(0, amountCents - (paidCentsByPeriod.get(period) ?? 0));
  }
  return fromCents(usedCents);
}

export function exceedsCardLimit(input: { limit: number; used: number; amount: number }) {
  return toCents(input.used) + toCents(input.amount) > toCents(input.limit);
}

function sumInvoiceCentsByPeriod(movements: CardInvoiceMovement[]) {
  const centsByPeriod = new Map<string, number>();
  for (const movement of movements) {
    centsByPeriod.set(
      movement.period,
      (centsByPeriod.get(movement.period) ?? 0) - toCents(movement.amount),
    );
  }
  return centsByPeriod;
}

export function areValidInvoiceDates(input: { closingDate: string; dueDate: string }) {
  return input.closingDate < input.dueDate;
}

/** How far custom dates may move from the invoice's own month. */
export const maximumInvoiceDateShiftMonths = 3;

export function areInvoiceDatesNearPeriod(input: {
  closingDate: string;
  dueDate: string;
  period: string;
}) {
  const [year, month] = input.period.split("-").map(Number) as [number, number];
  const invoiceMonth = year * 12 + month;
  return [input.closingDate, input.dueDate].every((date) => {
    const [dateYear, dateMonth] = date.split("-").map(Number) as [number, number];
    return Math.abs(dateYear * 12 + dateMonth - invoiceMonth) <= maximumInvoiceDateShiftMonths;
  });
}

export function getInvoiceDates(input: {
  period: string;
  closingDay: number | null;
  closingRule?: CardClosingRule;
  dueDay: number;
}) {
  const [year, month] = input.period.split("-").map(Number) as [number, number];
  const invoiceMonthIndex = month - 1;
  const nominalDueDate = createClampedDate(year, invoiceMonthIndex, input.dueDay);
  // Preserve the established cycle anchor independently of payment adjustment rules.
  const cycleDueDate = moveToNextWeekday(nominalDueDate);
  const closingRule = input.closingRule ?? {
    type: "fixedDay" as const,
    closingDay: input.closingDay ?? 1,
  };
  let closingDate: Date;
  if (closingRule.type === "fixedDay") {
    const sameMonthClosing = createClampedDate(year, invoiceMonthIndex, closingRule.closingDay);
    closingDate =
      input.dueDay <= closingRule.closingDay
        ? createClampedDate(year, invoiceMonthIndex - 1, closingRule.closingDay)
        : sameMonthClosing;
  } else {
    closingDate = subtractDays(cycleDueDate, closingRule.days, closingRule.mode);
  }

  let effectiveClosingDate = closingRule.closingDayPurchasesNextInvoice
    ? subtractDays(closingDate, 1, "calendarDays")
    : closingDate;
  if (effectiveClosingDate >= nominalDueDate) {
    effectiveClosingDate = subtractDays(nominalDueDate, 1, "calendarDays");
  }

  return {
    closingDate: toDateString(effectiveClosingDate),
    dueDate: toDateString(nominalDueDate),
  };
}

function moveToNextWeekday(date: Date) {
  const result = new Date(date);
  if (result.getUTCDay() === 6) result.setUTCDate(result.getUTCDate() + 2);
  if (result.getUTCDay() === 0) result.setUTCDate(result.getUTCDate() + 1);
  return result;
}

function subtractDays(date: Date, days: number, mode: CardClosingOffsetMode) {
  const result = new Date(date);
  let remaining = days;
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() - 1);
    if (mode === "calendarDays" || (result.getUTCDay() !== 0 && result.getUTCDay() !== 6)) {
      remaining -= 1;
    }
  }
  return result;
}

function resolveInvoiceStatus(input: {
  amountCents: number;
  paymentStatus: "pending" | "paid";
  today: string;
  closingDate: string;
  dueDate: string;
}): CardInvoiceStatus {
  if (input.paymentStatus === "paid") return "paid";
  // An invoice with nothing to pay closes, but is never late.
  if (input.amountCents > 0 && input.today > input.dueDate) return "overdue";
  if (input.today > input.closingDate) return "closed";
  return "open";
}

function createClampedDate(year: number, monthIndex: number, day: number) {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex, Math.min(day, lastDay)));
}

function toDateString(date: Date) {
  return date.toISOString().slice(0, 10);
}
