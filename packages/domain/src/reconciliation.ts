import { toCents } from "./money";
import type { TransactionOrigin, TransactionType } from "./transactions";

/**
 * Reconciliation pairs something observed outside the ledger (a bank statement row, a captured
 * notification) with a transaction the user already registered, so the same money is not
 * recorded twice. Matching never decides on its own: it ranks candidates and says whether the
 * best one stands out; the user confirms.
 */

export const reconciliationDefaultToleranceDays = 3;
export const reconciliationMaximumToleranceDays = 15;

/** How much a candidate must lead the runner-up to be presented as the single suggestion. */
const clearLeadScore = 0.2;
const dateWeight = 0.6;
const descriptionWeight = 0.4;
const minimumTokenLength = 2;
const millisecondsPerDay = 86_400_000;

export const reconciliationStatuses = ["none", "single", "multiple"] as const;
/** What an imported statement row becomes: a new transaction or a link to an existing one. */
export const importRowResolutions = ["create", "reconcile"] as const;
export type ImportRowResolution = (typeof importRowResolutions)[number];
export type ReconciliationStatus = (typeof reconciliationStatuses)[number];

export type ReconciliationTarget = {
  /** Absolute amount observed outside the ledger, in currency units. */
  amount: number;
  /** Calendar date (YYYY-MM-DD) observed outside the ledger. */
  date: string;
  description: string | null;
};

export type ReconciliationCandidate = {
  id: string;
  name: string;
  /** Expected amount, signed or not; only its absolute value is compared. */
  amount: number;
  purchaseDate: string;
  isSettled: boolean;
  settledAmount: number | null;
  settledDate: string | null;
  /** Interest and fines recorded apart when it was settled; the bank shows them in one payment. */
  lateChargeAmount?: number;
};

export type ReconciliationMatch<T extends ReconciliationCandidate> = {
  candidate: T;
  /** Date of the transaction closest to the target: its purchase or its settlement. */
  referenceDate: string;
  dayDistance: number;
  descriptionSimilarity: number;
  score: number;
};

export type ReconciliationResult<T extends ReconciliationCandidate> = {
  status: ReconciliationStatus;
  /** Best ranked first. */
  matches: ReconciliationMatch<T>[];
};

export type ReconciliationAssignment<T extends ReconciliationCandidate> =
  ReconciliationResult<T> & {
    /** Candidate reserved for this target; never reserved for another target of the batch. */
    suggestedCandidateId: string | null;
  };

export type ReconciliationOptions = { toleranceDays?: number };

/** Movements a bank statement also shows; adjustments and person settlements are not on it. */
export const importReconcilableOrigins = [
  "regular",
  "invoicePayment",
  "refund",
  "debtPayment",
  "recordedDebtPayment",
] as const satisfies readonly TransactionOrigin[];

/** Movements a captured payment notification can be. */
export const inboxReconcilableOrigins = [
  "regular",
  "invoicePayment",
  "debtPayment",
  "recordedDebtPayment",
] as const satisfies readonly TransactionOrigin[];

/** Calendar dates (inclusive) a batch of targets can find candidates in. */
export function getReconciliationWindow(
  dates: readonly string[],
  options: ReconciliationOptions = {},
) {
  if (!dates.length) throw new RangeError("A reconciliation window needs at least one date");
  const toleranceDays = resolveToleranceDays(options);
  const sorted = [...dates].sort();
  return {
    from: shiftCalendarDate(sorted[0] as string, -toleranceDays),
    to: shiftCalendarDate(sorted.at(-1) as string, toleranceDays),
  };
}

/** A statement expense is money leaving the account; an income is money entering it. */
export function matchesStatementDirection(signedAmount: number, type: "income" | "expense") {
  return type === "expense" ? signedAmount < 0 : signedAmount > 0;
}

/** Whether a statement row may be the transaction: same direction, from a reconcilable origin. */
export function isImportReconcilable(
  transaction: { origin: TransactionOrigin; amount: number },
  type: "income" | "expense",
) {
  return (
    (importReconcilableOrigins as readonly TransactionOrigin[]).includes(transaction.origin) &&
    matchesStatementDirection(transaction.amount, type)
  );
}

/**
 * Whether a capture may be linked to the transaction. A transfer between the user's own accounts
 * is one payment, so only its outgoing leg is offered.
 */
export function isInboxReconcilable(transaction: {
  origin: TransactionOrigin;
  type: TransactionType;
  amount: number;
}) {
  return (
    (inboxReconcilableOrigins as readonly TransactionOrigin[]).includes(transaction.origin) &&
    (transaction.type !== "transfer" || transaction.amount < 0)
  );
}

/**
 * Amounts and dates a transaction can be recognised by. A settled one is known both by what was
 * expected and by what actually moved: a boleto paid with interest moves more than expected, and a
 * past purchase registered as paid gets today's settlement date while the bank shows the purchase.
 */
export function getReconciliationReferences(candidate: ReconciliationCandidate) {
  const settled = candidate.isSettled;
  const lateChargeCents = settled ? Math.abs(toCents(candidate.lateChargeAmount ?? 0)) : 0;
  const paidCents =
    lateChargeCents > 0
      ? Math.abs(toCents(candidate.settledAmount ?? candidate.amount)) + lateChargeCents
      : null;
  const amounts = [candidate.amount, settled ? candidate.settledAmount : null]
    .flatMap((value) => (value === null ? [] : [Math.abs(toCents(value))]))
    .concat(paidCents === null ? [] : [paidCents]);
  const dates = [candidate.purchaseDate, settled ? candidate.settledDate : null].flatMap((value) =>
    value === null ? [] : [value],
  );
  return { amountsCents: [...new Set(amounts)], dates: [...new Set(dates)] };
}

export function rankReconciliationCandidates<T extends ReconciliationCandidate>(
  target: ReconciliationTarget,
  candidates: readonly T[],
  options: ReconciliationOptions = {},
): ReconciliationResult<T> {
  const matches = listMatches(target, candidates, resolveToleranceDays(options));
  return { status: classify(matches), matches };
}

/**
 * Ranks every target of a batch and reserves each candidate for at most one target, best pairs
 * first, so two identical statement rows never point at the same transaction.
 */
export function assignReconciliationMatches<K, T extends ReconciliationCandidate>(
  targets: ReadonlyArray<{ key: K; target: ReconciliationTarget }>,
  candidates: readonly T[],
  options: ReconciliationOptions = {},
): Map<K, ReconciliationAssignment<T>> {
  const toleranceDays = resolveToleranceDays(options);
  const ranked = targets.map((entry, order) => ({
    ...entry,
    order,
    matches: listMatches(entry.target, candidates, toleranceDays),
  }));
  const pairs = ranked
    .flatMap((entry) => entry.matches.map((match) => ({ entry, match })))
    .sort(
      (left, right) =>
        right.match.score - left.match.score ||
        left.match.dayDistance - right.match.dayDistance ||
        left.entry.order - right.entry.order,
    );

  const reservedByCandidate = new Map<string, number>();
  const reservedByTarget = new Map<number, string>();
  for (const { entry, match } of pairs) {
    if (reservedByTarget.has(entry.order) || reservedByCandidate.has(match.candidate.id)) continue;
    reservedByTarget.set(entry.order, match.candidate.id);
    reservedByCandidate.set(match.candidate.id, entry.order);
  }

  return new Map(
    ranked.map((entry) => {
      const available = entry.matches.filter((match) => {
        const owner = reservedByCandidate.get(match.candidate.id);
        return owner === undefined || owner === entry.order;
      });
      return [
        entry.key,
        {
          status: classify(available),
          matches: available,
          suggestedCandidateId: reservedByTarget.get(entry.order) ?? null,
        },
      ];
    }),
  );
}

export function getDescriptionSimilarity(left: string | null, right: string | null) {
  const leftTokens = tokenize(left);
  const rightTokens = tokenize(right);
  if (!leftTokens.size || !rightTokens.size) return 0;
  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared += 1;
  return shared / (leftTokens.size + rightTokens.size - shared);
}

function listMatches<T extends ReconciliationCandidate>(
  target: ReconciliationTarget,
  candidates: readonly T[],
  toleranceDays: number,
): ReconciliationMatch<T>[] {
  const targetCents = Math.abs(toCents(target.amount));
  return candidates
    .flatMap((candidate) => {
      const references = getReconciliationReferences(candidate);
      if (!references.amountsCents.includes(targetCents)) return [];
      const [closest] = references.dates
        .map((date) => ({
          date,
          distance: Math.abs(differenceInCalendarDays(date, target.date)),
        }))
        .sort((left, right) => left.distance - right.distance);
      if (!closest || closest.distance > toleranceDays) return [];
      const dayDistance = closest.distance;
      const descriptionSimilarity = getDescriptionSimilarity(target.description, candidate.name);
      const score =
        dateWeight * (1 - dayDistance / (toleranceDays + 1)) +
        descriptionWeight * descriptionSimilarity;
      return [
        { candidate, referenceDate: closest.date, dayDistance, descriptionSimilarity, score },
      ];
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.dayDistance - right.dayDistance ||
        left.candidate.id.localeCompare(right.candidate.id),
    );
}

function classify(matches: readonly ReconciliationMatch<ReconciliationCandidate>[]) {
  const [best, runnerUp] = matches;
  if (!best) return "none";
  if (!runnerUp || best.score - runnerUp.score >= clearLeadScore - 1e-9) return "single";
  return "multiple";
}

function resolveToleranceDays(options: ReconciliationOptions) {
  const toleranceDays = options.toleranceDays ?? reconciliationDefaultToleranceDays;
  if (
    !Number.isInteger(toleranceDays) ||
    toleranceDays < 0 ||
    toleranceDays > reconciliationMaximumToleranceDays
  ) {
    throw new RangeError("Reconciliation tolerance must be a whole number of days within limits");
  }
  return toleranceDays;
}

function tokenize(value: string | null) {
  if (!value) return new Set<string>();
  return new Set(
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLocaleLowerCase("pt-BR")
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= minimumTokenLength),
  );
}

function shiftCalendarDate(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function differenceInCalendarDays(date: string, reference: string) {
  return Math.round(
    (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${reference}T00:00:00.000Z`)) /
      millisecondsPerDay,
  );
}
