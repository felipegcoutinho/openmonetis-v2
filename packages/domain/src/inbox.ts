import type { InboxRuleResolution } from "./inbox-rules";
import { reconciliationDefaultToleranceDays } from "./reconciliation";

export const inboxItemStatuses = ["pending", "processed", "discarded"] as const;
export const inboxClearableStatuses = ["processed", "discarded"] as const;
/** How a processed capture was resolved: by creating a transaction or by linking an existing one. */
export const inboxItemResolutions = ["created", "reconciled"] as const;

export type InboxItemStatus = (typeof inboxItemStatuses)[number];
export type InboxClearableStatus = (typeof inboxClearableStatuses)[number];
export type InboxItemResolution = (typeof inboxItemResolutions)[number];

export const inboxSourceAppMaximumLength = 255;
export const inboxSourceAppNameMaximumLength = 255;
export const inboxOriginalTitleMaximumLength = 500;
export const inboxOriginalTextMaximumLength = 2_000;
export const inboxParsedNameMaximumLength = 160;
export const inboxClientIdMaximumLength = 255;
export const inboxBatchMaximumSize = 50;
export const inboxSuggestedConfirmMaximumItems = 50;
export const inboxMaximumPastAgeDays = 365;
export const inboxMaximumFutureSkewMinutes = 10;

export type InboxTransitionCode =
  | "inbox_item_already_processed"
  | "inbox_item_already_pending"
  | "inbox_item_invalid_transition"
  | "inbox_item_not_reconciled";

export class InboxTransitionError extends Error {
  readonly code: InboxTransitionCode;

  constructor(code: InboxTransitionCode, message: string) {
    super(message);
    this.name = "InboxTransitionError";
    this.code = code;
  }
}

export function assertInboxItemTransition(
  currentStatus: InboxItemStatus,
  targetStatus: InboxItemStatus,
) {
  if (currentStatus === targetStatus) {
    throw new InboxTransitionError(
      targetStatus === "processed"
        ? "inbox_item_already_processed"
        : targetStatus === "pending"
          ? "inbox_item_already_pending"
          : "inbox_item_invalid_transition",
      "The inbox item is already in the requested state",
    );
  }

  const allowed =
    (currentStatus === "pending" && ["processed", "discarded"].includes(targetStatus)) ||
    (currentStatus === "discarded" && targetStatus === "pending");

  if (!allowed) {
    throw new InboxTransitionError(
      "inbox_item_invalid_transition",
      "The inbox item cannot move to the requested state",
    );
  }
}

/**
 * Only a capture linked to a transaction the user already had can go back to pending: the
 * transaction stays untouched. Undoing a capture that created its transaction would leave that
 * transaction behind and invite a duplicate, so it is refused.
 */
export function assertInboxItemUnlink(
  currentStatus: InboxItemStatus,
  resolution: InboxItemResolution | null,
) {
  if (currentStatus !== "processed" || resolution !== "reconciled") {
    throw new InboxTransitionError(
      "inbox_item_not_reconciled",
      "Only captures linked to an existing transaction can be unlinked",
    );
  }
}

export function normalizeInboxSingleLine(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

const inboxSourceGenericWords = new Set(["app", "banco", "bank", "cartao", "card", "conta"]);

export function getInboxSourceNameMatchScore(sourceName: string, entityName: string) {
  const sourceKey = getInboxSourceMatchKey(sourceName);
  const entityKey = getInboxSourceMatchKey(entityName);
  if (!sourceKey || !entityKey) return 0;
  if (sourceKey === entityKey) return 2;

  const shortestLength = Math.min(sourceKey.length, entityKey.length);
  if (shortestLength >= 3 && (sourceKey.includes(entityKey) || entityKey.includes(sourceKey))) {
    return 1;
  }

  return 0;
}

export type InboxSummarySource = {
  id: string;
  kind: "account" | "card";
  logo: string | null;
  name: string;
};

export function summarizePendingInboxBySource(
  items: Array<{ sourceAppName: string | null; amount: number | null }>,
  cards: Array<{ id: string; name: string; logo: string | null }>,
  accounts: Array<{ id: string; name: string; logo: string | null }>,
) {
  const summaries = new Map<
    string,
    {
      amountCents: number;
      count: number;
      source: InboxSummarySource;
    }
  >();
  let totalAmountCents = 0;
  let unidentifiedAmountCents = 0;
  let unidentifiedCount = 0;

  for (const item of items) {
    const amountCents =
      item.amount !== null && Number.isFinite(item.amount) ? Math.round(item.amount * 100) : 0;
    totalAmountCents += amountCents;
    const source = findInboxSourceMatch(item.sourceAppName, cards, accounts);

    if (!source) {
      unidentifiedAmountCents += amountCents;
      unidentifiedCount += 1;
      continue;
    }

    const summaryKey = `${source.kind}:${source.id}`;
    const current = summaries.get(summaryKey) ?? {
      amountCents: 0,
      count: 0,
      source,
    };
    current.amountCents += amountCents;
    current.count += 1;
    summaries.set(summaryKey, current);
  }

  return {
    totalAmount: totalAmountCents / 100,
    pendingCount: items.length,
    sources: [...summaries.values()]
      .map(({ amountCents, source, ...summary }) => ({
        ...source,
        ...summary,
        amount: amountCents / 100,
      }))
      .sort((left, right) => right.amount - left.amount || left.name.localeCompare(right.name)),
    unidentifiedAmount: unidentifiedAmountCents / 100,
    unidentifiedCount,
  };
}

function findInboxSourceMatch<T extends { id: string; logo: string | null; name: string }>(
  sourceAppName: string | null,
  cards: T[],
  accounts: T[],
): InboxSummarySource | null {
  if (!sourceAppName) return null;

  const cardMatch = findBestInboxSourceMatch(sourceAppName, cards);
  const accountMatch = findBestInboxSourceMatch(sourceAppName, accounts);
  if (cardMatch.score === 0 && accountMatch.score === 0) return null;

  const kind = cardMatch.score >= accountMatch.score && cardMatch.entity ? "card" : "account";
  const entity = kind === "card" ? cardMatch.entity : accountMatch.entity;
  return entity ? { id: entity.id, kind, logo: entity.logo, name: entity.name } : null;
}

function findBestInboxSourceMatch<T extends { name: string }>(sourceName: string, entities: T[]) {
  return entities.reduce<{ entity: T | null; score: number }>(
    (best, entity) => {
      const score = getInboxSourceNameMatchScore(sourceName, entity.name);
      return score > best.score ? { entity, score } : best;
    },
    { entity: null, score: 0 },
  );
}

function getInboxSourceMatchKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word && !inboxSourceGenericWords.has(word))
    .join(" ");
}

export function isInboxNotificationTimestampAllowed(timestamp: Date, now = new Date()) {
  if (Number.isNaN(timestamp.getTime())) return false;

  const age = now.getTime() - timestamp.getTime();
  const maximumPastAge = inboxMaximumPastAgeDays * 24 * 60 * 60 * 1_000;
  const maximumFutureSkew = inboxMaximumFutureSkewMinutes * 60 * 1_000;

  return age <= maximumPastAge && age >= -maximumFutureSkew;
}

export type InboxUniqueSourceMatch =
  | { status: "none" }
  | { status: "ambiguous" }
  | { status: "unique"; source: InboxSummarySource };

/**
 * Resolves a single unambiguous account or card for batch confirmation.
 * Any tie at the highest score (card vs. account or multiple entities) stays ambiguous.
 */
export function resolveUniqueInboxSourceMatch<
  T extends { id: string; logo: string | null; name: string },
>(
  sourceAppName: string | null,
  cards: readonly T[],
  accounts: readonly T[],
): InboxUniqueSourceMatch {
  if (!sourceAppName) return { status: "none" };

  let bestScore = 0;
  let winners: InboxSummarySource[] = [];

  for (const [kind, entities] of [
    ["card", cards],
    ["account", accounts],
  ] as const) {
    for (const entity of entities) {
      const score = getInboxSourceNameMatchScore(sourceAppName, entity.name);
      if (score === 0 || score < bestScore) continue;
      const candidate: InboxSummarySource = {
        id: entity.id,
        kind,
        logo: entity.logo,
        name: entity.name,
      };
      if (score > bestScore) {
        bestScore = score;
        winners = [candidate];
      } else {
        winners.push(candidate);
      }
    }
  }

  if (bestScore === 0) return { status: "none" };
  if (winners.length > 1) return { status: "ambiguous" };
  return { status: "unique", source: winners[0] as InboxSummarySource };
}

const unsafeInboxBatchTextPatterns = [
  /\b(estorno|estornad[oa]|reembolso|reembolsad[oa]|cancelad[oa]|cancelamento|devolvid[oa]|devolucao)\b/,
  /\b(recebeu|recebid[oa]|creditad[oa]|deposito|rendimento|cashback)\b/,
  /\b(parcela|parcelas|parcelad[oa]|em\s+(?:[2-9]|[1-9]\d+)\s*x)\b/,
  /\b([2-9]|[1-9]\d+)\s*x\s*(de\b|r\$|(sem|com)\s+juros\b|s\/\s*juros\b)/,
  /\d,\d{2}\s*(em\s+)?([2-9]|[1-9]\d+)\s*x\b/,
];

/**
 * Conservative text guard for batch confirmation: refunds, incoming transfers/Pix, and
 * installments stay in the regular pending queue so they are never misclassified as single expenses.
 */
export function hasUnsafeInboxBatchCaptureText(
  originalTitle: string | null,
  originalText: string,
): boolean {
  const combined = `${originalTitle ?? ""} ${originalText}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();

  if (!combined) return false;
  return unsafeInboxBatchTextPatterns.some((pattern) => pattern.test(combined));
}

export const inboxSuggestedConfirmationSkipReasons = [
  "missing_required_fields",
  "no_rule_applied",
  "no_source_match",
  "ambiguous_source",
  "unsafe_capture_text",
  "existing_match",
  "duplicate_in_batch",
  "invoice_already_paid",
  "card_limit_exceeded",
  "no_default_person",
] as const;
export type InboxSuggestedConfirmationSkipReason =
  (typeof inboxSuggestedConfirmationSkipReasons)[number];

export type InboxSuggestedConfirmationCandidate = {
  id: string;
  sourceAppName: string | null;
  originalTitle: string | null;
  originalText: string;
  parsedName: string | null;
  parsedAmount: number | null;
  purchaseDate: string;
  suggestion: InboxRuleResolution;
  hasExistingMatch: boolean;
  /** Derived invoice period when the matched source is a card. */
  invoicePeriod: string | null;
};

export type InboxSuggestedConfirmationCard = {
  id: string;
  name: string;
  logo: string | null;
  limitCents: number;
  usedCents: number;
  paidInvoicePeriods: ReadonlySet<string>;
};

export type InboxSuggestedConfirmationAccount = {
  id: string;
  name: string;
  logo: string | null;
};

export type InboxSuggestedConfirmationReadyItem = {
  id: string;
  name: string;
  amount: number;
  purchaseDate: string;
  source: InboxSummarySource;
  paymentMethod: "credit_card" | "pix";
  cardId: string | null;
  accountId: string | null;
  isSettled: boolean | null;
  categoryId: string | null;
  personId: string;
  usedDefaultPerson: boolean;
  appliedRules: InboxRuleResolution["appliedRules"];
};

export type InboxSuggestedConfirmationPlan = {
  ready: InboxSuggestedConfirmationReadyItem[];
  skipped: Array<{ id: string; reason: InboxSuggestedConfirmationSkipReason }>;
  skippedByReason: Partial<Record<InboxSuggestedConfirmationSkipReason, number>>;
  hasMore: boolean;
};

export function planInboxSuggestedConfirmations(input: {
  items: readonly InboxSuggestedConfirmationCandidate[];
  cards: readonly InboxSuggestedConfirmationCard[];
  accounts: readonly InboxSuggestedConfirmationAccount[];
  defaultPersonId: string | null;
  maxReadyItems?: number;
}): InboxSuggestedConfirmationPlan {
  const maxReadyItems = input.maxReadyItems ?? inboxSuggestedConfirmMaximumItems;
  const duplicateIds = findIntraBatchDuplicateIds(input.items);
  const cardsById = new Map(input.cards.map((card) => [card.id, card]));
  const runningCardUsedCents = new Map(input.cards.map((card) => [card.id, card.usedCents]));

  const ready: InboxSuggestedConfirmationReadyItem[] = [];
  const skipped: Array<{ id: string; reason: InboxSuggestedConfirmationSkipReason }> = [];
  const skippedByReason: Partial<Record<InboxSuggestedConfirmationSkipReason, number>> = {};
  let hasMore = false;

  const skip = (id: string, reason: InboxSuggestedConfirmationSkipReason) => {
    skipped.push({ id, reason });
    skippedByReason[reason] = (skippedByReason[reason] ?? 0) + 1;
  };

  for (const item of input.items) {
    const trimmedName = item.parsedName ? normalizeInboxSingleLine(item.parsedName) : "";
    if (
      !trimmedName ||
      item.parsedAmount === null ||
      !Number.isFinite(item.parsedAmount) ||
      item.parsedAmount <= 0
    ) {
      skip(item.id, "missing_required_fields");
      continue;
    }

    if (
      item.suggestion.appliedRules.length === 0 ||
      (!item.suggestion.categoryId && !item.suggestion.personId)
    ) {
      skip(item.id, "no_rule_applied");
      continue;
    }

    if (hasUnsafeInboxBatchCaptureText(item.originalTitle, item.originalText)) {
      skip(item.id, "unsafe_capture_text");
      continue;
    }

    if (item.hasExistingMatch) {
      skip(item.id, "existing_match");
      continue;
    }

    if (duplicateIds.has(item.id)) {
      skip(item.id, "duplicate_in_batch");
      continue;
    }

    const sourceMatch = resolveUniqueInboxSourceMatch(
      item.sourceAppName,
      input.cards,
      input.accounts,
    );
    if (sourceMatch.status === "none") {
      skip(item.id, "no_source_match");
      continue;
    }
    if (sourceMatch.status === "ambiguous") {
      skip(item.id, "ambiguous_source");
      continue;
    }

    const personId = item.suggestion.personId ?? input.defaultPersonId;
    if (!personId) {
      skip(item.id, "no_default_person");
      continue;
    }

    const amountCents = Math.round(item.parsedAmount * 100);
    if (sourceMatch.source.kind === "card") {
      const card = cardsById.get(sourceMatch.source.id);
      if (card) {
        if (item.invoicePeriod && card.paidInvoicePeriods.has(item.invoicePeriod)) {
          skip(item.id, "invoice_already_paid");
          continue;
        }
        const currentUsedCents = runningCardUsedCents.get(card.id) ?? card.usedCents;
        if (currentUsedCents + amountCents > card.limitCents) {
          skip(item.id, "card_limit_exceeded");
          continue;
        }
        if (ready.length < maxReadyItems) {
          runningCardUsedCents.set(card.id, currentUsedCents + amountCents);
        }
      }
    }

    if (ready.length >= maxReadyItems) {
      hasMore = true;
      continue;
    }

    const isCard = sourceMatch.source.kind === "card";
    ready.push({
      id: item.id,
      name: trimmedName,
      amount: amountCents / 100,
      purchaseDate: item.purchaseDate,
      source: sourceMatch.source,
      paymentMethod: isCard ? "credit_card" : "pix",
      cardId: isCard ? sourceMatch.source.id : null,
      accountId: isCard ? null : sourceMatch.source.id,
      isSettled: isCard ? null : true,
      categoryId: item.suggestion.categoryId,
      personId,
      usedDefaultPerson: item.suggestion.personId === null,
      appliedRules: item.suggestion.appliedRules,
    });
  }

  return { ready, skipped, skippedByReason, hasMore };
}

function findIntraBatchDuplicateIds(
  items: readonly Pick<
    InboxSuggestedConfirmationCandidate,
    "id" | "parsedAmount" | "purchaseDate"
  >[],
): Set<string> {
  const byAmountCents = new Map<number, Array<{ id: string; dayNumber: number }>>();
  for (const item of items) {
    if (
      item.parsedAmount === null ||
      !Number.isFinite(item.parsedAmount) ||
      item.parsedAmount <= 0
    ) {
      continue;
    }
    const dayNumber = parseCalendarDayNumber(item.purchaseDate);
    if (dayNumber === null) continue;
    const amountCents = Math.round(item.parsedAmount * 100);
    const list = byAmountCents.get(amountCents) ?? [];
    list.push({ id: item.id, dayNumber });
    byAmountCents.set(amountCents, list);
  }

  const duplicates = new Set<string>();
  for (const group of byAmountCents.values()) {
    if (group.length < 2) continue;
    for (let left = 0; left < group.length; left += 1) {
      for (let right = left + 1; right < group.length; right += 1) {
        const leftEntry = group[left] as { id: string; dayNumber: number };
        const rightEntry = group[right] as { id: string; dayNumber: number };
        if (
          Math.abs(leftEntry.dayNumber - rightEntry.dayNumber) <= reconciliationDefaultToleranceDays
        ) {
          duplicates.add(leftEntry.id);
          duplicates.add(rightEntry.id);
        }
      }
    }
  }
  return duplicates;
}

function parseCalendarDayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}
