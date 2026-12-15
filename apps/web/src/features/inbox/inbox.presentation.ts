import {
  getInboxSourceNameMatchScore,
  type InboxSuggestedConfirmationSkipReason,
} from "@openmonetis/domain/inbox";
import {
  dateOnlyToSafeInstant,
  differenceInCalendarDaysFromTodayInBrazil,
  formatDateInBrazil,
  getBrazilDateParts,
  getCurrentDateInBrazil,
} from "@openmonetis/shared/date-time";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CardOutput } from "@openmonetis/validators/cards";
import type {
  ConfirmSuggestedInboxItemsOutput,
  InboxItemSummaryOutput,
  InboxMatchesOutput,
  InboxMatchStatusOutput,
} from "@openmonetis/validators/inbox";
import { formatCurrency } from "../../lib/money-presentation";

export type InboxSourceMatch = {
  id: string;
  kind: "account" | "card";
  logo: string | null;
  name: string;
};

type InboxDateGroup = {
  dateKey: string;
  items: InboxItemSummaryOutput[];
  label: string;
};

export const inboxStatusLabels = {
  pending: "Pendentes",
  processed: "Confirmados",
  discarded: "Descartados",
} as const;

export function formatInboxAmount(value: number | null) {
  if (value === null) return null;
  return formatCurrency(value);
}

export function formatInboxTimestamp(value: string) {
  return formatDateInBrazil(new Date(value), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatInboxTime(value: string) {
  return formatDateInBrazil(new Date(value), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getInboxPurchaseDate(value: string) {
  return getCurrentDateInBrazil(new Date(value));
}

export function formatInboxFilterDate(value: string, now = new Date()) {
  return getInboxDateGroupLabel(value, now);
}

export function groupInboxItemsByDate(
  items: InboxItemSummaryOutput[],
  now = new Date(),
): InboxDateGroup[] {
  const groups = new Map<string, InboxItemSummaryOutput[]>();
  for (const item of items) {
    const key = getInboxDateKey(item.notificationTimestamp);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([dateKey, groupItems]) => ({
      dateKey,
      items: groupItems,
      label: getInboxDateGroupLabel(dateKey, now),
    }));
}

export function getInboxItemTitle(item: InboxItemSummaryOutput) {
  return item.parsedName ?? "Notificação financeira";
}

export function getInboxSourceInitials(value: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return "APP";
  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toLocaleUpperCase("pt-BR");
}

export function getInboxSourceMatch(
  sourceAppName: string | null,
  accounts: AccountOutput[],
  cards: CardOutput[],
): InboxSourceMatch | null {
  if (!sourceAppName) return null;

  const cardMatch = getBestSourceMatch(
    sourceAppName,
    cards.filter((card) => card.status === "active"),
  );
  const accountMatch = getBestSourceMatch(
    sourceAppName,
    accounts.filter((account) => !account.isArchived),
  );

  if (cardMatch.score === 0 && accountMatch.score === 0) return null;
  if (cardMatch.score >= accountMatch.score && cardMatch.entity) {
    const matchedCard = cardMatch.entity;
    return {
      id: matchedCard.id,
      kind: "card",
      logo: matchedCard.logo,
      name: matchedCard.name,
    };
  }

  const matchedAccount = accountMatch.entity;
  if (!matchedAccount) return null;
  return {
    id: matchedAccount.id,
    kind: "account",
    logo: matchedAccount.logo,
    name: matchedAccount.name,
  };
}

function getBestSourceMatch<T extends { name: string }>(sourceName: string, entities: T[]) {
  return entities.reduce<{ entity: T | null; score: number }>(
    (best, entity) => {
      const score = getInboxSourceNameMatchScore(sourceName, entity.name);
      return score > best.score ? { entity, score } : best;
    },
    { entity: null, score: 0 },
  );
}

function getInboxDateKey(value: string) {
  const { day, month, year } = getBrazilDateParts(new Date(value));
  return `${year}-${month}-${day}`;
}

function getInboxDateGroupLabel(dateKey: string, now: Date) {
  const difference = differenceInCalendarDaysFromTodayInBrazil(dateKey, now);
  if (difference === 0) return "Hoje";
  if (difference === -1) return "Ontem";

  const currentYear = getCurrentDateInBrazil(now).slice(0, 4);
  return formatDateInBrazil(dateOnlyToSafeInstant(dateKey), {
    day: "numeric",
    month: "long",
    year: dateKey.startsWith(currentYear) ? undefined : "numeric",
  });
}

export type InboxMatchCandidate = InboxMatchesOutput["candidates"][number];

export function formatInboxMatchDayDistance(days: number) {
  if (days === 0) return "Mesmo dia";
  return days === 1 ? "1 dia de diferença" : `${days} dias de diferença`;
}

export function formatInboxMatchDate(value: string) {
  return formatDateInBrazil(dateOnlyToSafeInstant(value), { day: "2-digit", month: "short" });
}

/** What moved once settled, what was expected while pending, on the date closest to the capture. */
export function getInboxMatchReference(candidate: InboxMatchCandidate) {
  return {
    amount: candidate.isSettled ? (candidate.settledAmount ?? candidate.amount) : candidate.amount,
    date: candidate.referenceDate,
  };
}

export function getInboxMatchSourceLabel(candidate: InboxMatchCandidate) {
  if (candidate.cardName) return `Cartão · ${candidate.cardName}`;
  if (candidate.accountName) return `Conta · ${candidate.accountName}`;
  return null;
}

/** Short list badge for a pending capture that may already be registered; null when none. */
export function getInboxMatchStatusLabel(
  match: Pick<InboxMatchStatusOutput["items"][number], "status" | "candidateCount"> | undefined,
) {
  if (!match || match.status === "none") return null;
  return match.status === "single"
    ? "Possível correspondência"
    : `${match.candidateCount} correspondências possíveis`;
}

export function getInboxMatchesDescription(matches: InboxMatchesOutput) {
  if (matches.status === "single") {
    return "Encontramos um lançamento com o mesmo valor perto da data da captura. Concilie para não registrar a mesma movimentação duas vezes.";
  }
  return `Encontramos ${matches.candidates.length} lançamentos com o mesmo valor perto da data da captura. Escolha o correspondente ou crie um novo.`;
}

export function getInboxReconcileErrorMessage(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  switch (code) {
    case "inbox_transaction_already_linked":
      return "Esse lançamento já está vinculado a outra captura.";
    case "transaction_not_found":
      return "O lançamento não existe mais. Atualize a lista.";
    case "inbox_transaction_not_reconcilable":
      return "Esse lançamento não pode ser vinculado a uma captura.";
    case "inbox_item_state_conflict":
    case "inbox_item_already_processed":
    case "inbox_item_invalid_transition":
      return "A captura mudou. Atualize a lista e tente de novo.";
    default:
      return "Não foi possível conciliar a captura.";
  }
}

const skipReasonLabels: Record<InboxSuggestedConfirmationSkipReason, string> = {
  missing_required_fields: "sem nome ou valor",
  no_rule_applied: "sem regra aplicada",
  no_source_match: "conta ou cartão não identificado",
  ambiguous_source: "mais de uma conta/cartão compatível",
  unsafe_capture_text: "possível estorno, entrada ou parcelamento",
  existing_match: "possível lançamento já registrado",
  duplicate_in_batch: "possível duplicata na fila",
  invoice_already_paid: "fatura já paga",
  card_limit_exceeded: "limite do cartão insuficiente",
  no_default_person: "sem pessoa ativa padrão",
};

export function getInboxBatchSkipReasonLabel(reason: InboxSuggestedConfirmationSkipReason) {
  return skipReasonLabels[reason];
}

export function formatInboxBatchSkipReasons(
  skippedByReason: Partial<Record<InboxSuggestedConfirmationSkipReason, number>>,
) {
  return (Object.entries(skippedByReason) as Array<[InboxSuggestedConfirmationSkipReason, number]>)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([reason, count]) => `${count} ${skipReasonLabels[reason]}`);
}

export function formatInboxBatchConfirmSummary(result: ConfirmSuggestedInboxItemsOutput) {
  const confirmedLabel =
    result.confirmedCount === 1
      ? "1 captura confirmada"
      : `${result.confirmedCount} capturas confirmadas`;
  if (result.failedCount === 0) return confirmedLabel;
  const failedLabel =
    result.failedCount === 1 ? "1 mantida na fila" : `${result.failedCount} mantidas na fila`;
  return result.confirmedCount === 0
    ? `Nenhuma captura confirmada (${failedLabel}).`
    : `${confirmedLabel} e ${failedLabel}.`;
}
