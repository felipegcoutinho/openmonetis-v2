import {
  balanceAdjustmentCategoryName,
  invoicePaymentCategoryName,
  lateChargeCategoryName,
} from "@openmonetis/domain/categories";
import { isSupportedDate, isSupportedPeriod } from "@openmonetis/domain/date-range";
import type { BulkTransactionTarget } from "@openmonetis/domain/transactions";
import { dateOnlyToSafeInstant, formatDateInBrazil } from "@openmonetis/shared/date-time";
import {
  type BudgetBucketFilter,
  budgetBucketFilterValues,
} from "@openmonetis/validators/budget-rule";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import {
  type InstallmentOptionOutput,
  type TransactionImportResult,
  type TransactionInput,
  type TransactionOutput,
  type TransactionSort,
  transactionSorts,
} from "@openmonetis/validators/transactions";
import {
  Banknote,
  Barcode,
  CalendarClock,
  Check,
  CreditCard,
  Landmark,
  type LucideIcon,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { formatCurrency } from "../../lib/money-presentation";

export { formatCurrency as formatTransactionFilterAmount } from "../../lib/money-presentation";

export function downloadTransactionExport(file: {
  contentBase64: string;
  contentType: string;
  fileName: string;
}) {
  const content = Uint8Array.from(atob(file.contentBase64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([content], { type: file.contentType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

type TransactionType = TransactionInput["type"];
type TransactionCondition = NonNullable<TransactionInput["condition"]>;
type PaymentMethod = TransactionInput["paymentMethod"];
type RecurrenceFrequency = NonNullable<TransactionInput["recurrenceFrequency"]>;
type TransactionOrigin = TransactionOutput["origin"];

export const transactionConditionIcons: Record<TransactionCondition, LucideIcon> = {
  single: Check,
  installment: CalendarClock,
  recurring: RefreshCw,
};

export const paymentMethodIcons: Record<NonNullable<PaymentMethod>, LucideIcon> = {
  credit_card: CreditCard,
  debit_card: CreditCard,
  pix: QrCode,
  cash: Banknote,
  boleto: Barcode,
  benefits: Landmark,
  bank_transfer: Landmark,
};

export type TransactionsSearch = {
  edit?: string;
  period?: string;
  q?: string;
  type?: TransactionType;
  condition?: TransactionCondition;
  paymentMethod?: PaymentMethod;
  settlement?: "paid" | "unpaid" | "invoice";
  budgetBucket?: BudgetBucketFilter;
  sort?: TransactionSort;
  people?: string;
  categories?: string;
  tags?: string;
  withoutTags?: true;
  accounts?: string;
  cards?: string;
  minAmount?: number;
  maxAmount?: number;
  dateStart?: string;
  dateEnd?: string;
  hasAttachments?: true;
  payables?: true;
  isDivided?: true;
  page?: number;
  pageSize?: 5 | 10 | 20 | 30 | 40 | 50 | 100;
};

const datePattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const periodPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const slugListPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:,[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validSorts = new Set<TransactionSort>(transactionSorts);
const validBudgetBuckets = new Set<BudgetBucketFilter>(budgetBucketFilterValues);

function isValidIsoDate(value: string) {
  if (!datePattern.test(value) || !isSupportedDate(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function tagIdList(value: unknown) {
  if (typeof value !== "string" || !value.split(",").every((id) => uuidPattern.test(id)))
    return undefined;
  return [...new Set(value.toLowerCase().split(","))].join(",");
}

function slugList(value: unknown) {
  if (typeof value !== "string" || !slugListPattern.test(value)) return undefined;

  return [...new Set(value.split(","))].join(",");
}

export function validateTransactionsSearch(search: Record<string, unknown>): TransactionsSearch {
  const withoutTags = search.withoutTags === true || search.withoutTags === "true";
  const rawMinAmount = numberSearchValue(search.minAmount);
  const rawMaxAmount = numberSearchValue(search.maxAmount);
  const minAmount = rawMinAmount;
  const maxAmount =
    rawMinAmount !== undefined && rawMaxAmount !== undefined && rawMinAmount > rawMaxAmount
      ? undefined
      : rawMaxAmount;
  const rawDateStart =
    typeof search.dateStart === "string" && isValidIsoDate(search.dateStart)
      ? search.dateStart
      : undefined;
  const rawDateEnd =
    typeof search.dateEnd === "string" && isValidIsoDate(search.dateEnd)
      ? search.dateEnd
      : undefined;
  const dateStart = rawDateStart;
  const dateEnd = rawDateStart && rawDateEnd && rawDateStart > rawDateEnd ? undefined : rawDateEnd;

  return {
    edit:
      typeof search.edit === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search.edit)
        ? search.edit
        : undefined,
    period:
      typeof search.period === "string" &&
      periodPattern.test(search.period) &&
      isSupportedPeriod(search.period)
        ? search.period
        : undefined,
    q: typeof search.q === "string" && search.q.trim() ? search.q : undefined,
    type:
      search.type === "income" || search.type === "expense" || search.type === "transfer"
        ? search.type
        : undefined,
    condition:
      search.condition === "single" ||
      search.condition === "installment" ||
      search.condition === "recurring"
        ? search.condition
        : undefined,
    paymentMethod:
      search.paymentMethod === "credit_card" ||
      search.paymentMethod === "debit_card" ||
      search.paymentMethod === "pix" ||
      search.paymentMethod === "cash" ||
      search.paymentMethod === "boleto" ||
      search.paymentMethod === "benefits" ||
      search.paymentMethod === "bank_transfer"
        ? search.paymentMethod
        : undefined,
    settlement:
      search.settlement === "paid" ||
      search.settlement === "unpaid" ||
      search.settlement === "invoice"
        ? search.settlement
        : undefined,
    budgetBucket:
      typeof search.budgetBucket === "string" &&
      validBudgetBuckets.has(search.budgetBucket as BudgetBucketFilter)
        ? (search.budgetBucket as BudgetBucketFilter)
        : undefined,
    sort:
      typeof search.sort === "string" && validSorts.has(search.sort as TransactionSort)
        ? (search.sort as TransactionSort)
        : undefined,
    people: slugList(search.people),
    categories: slugList(search.categories),
    tags: withoutTags ? undefined : tagIdList(search.tags),
    withoutTags: withoutTags ? true : undefined,
    accounts: slugList(search.accounts),
    cards: slugList(search.cards),
    minAmount,
    maxAmount,
    dateStart,
    dateEnd,
    hasAttachments:
      search.hasAttachments === true || search.hasAttachments === "true" ? true : undefined,
    payables: search.payables === true || search.payables === "true" ? true : undefined,
    isDivided: search.isDivided === true || search.isDivided === "true" ? true : undefined,
    page: positiveIntegerSearchValue(search.page),
    pageSize: pageSizeSearchValue(search.pageSize),
  };
}

function numberSearchValue(value: unknown) {
  if (typeof value === "string" && value.trim() === "") return undefined;
  const amount = typeof value === "string" ? Number(value) : value;

  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}

function positiveIntegerSearchValue(value: unknown) {
  const page = typeof value === "string" ? Number(value) : value;

  return typeof page === "number" && Number.isInteger(page) && page > 1 ? page : undefined;
}

function pageSizeSearchValue(value: unknown): TransactionsSearch["pageSize"] {
  const size = typeof value === "string" ? Number(value) : value;

  return size === 5 ||
    size === 10 ||
    size === 20 ||
    size === 30 ||
    size === 40 ||
    size === 50 ||
    size === 100
    ? size
    : undefined;
}

export const transactionTypeLabels: Record<TransactionType, string> = {
  income: "Receita",
  expense: "Despesa",
  transfer: "Transferência",
};

export const transactionConditionLabels: Record<TransactionCondition, string> = {
  single: "Única",
  installment: "Parcelada",
  recurring: "Recorrente",
};

export const budgetBucketFilterLabels: Record<BudgetBucketFilter, string> = {
  needs: "Essenciais",
  wants: "Desejos",
  savings: "Poupança",
  unclassified: "Sem marcação",
};

export const transactionOriginLabels: Record<TransactionOrigin, string> = {
  regular: "Lançamento manual",
  invoicePayment: "Pagamento de fatura",
  refund: "Reembolso",
  accountBalanceAdjustment: "Ajuste de saldo",
  invoiceAdjustment: "Ajuste de fatura",
  personSettlement: "Repasse de pessoa",
  lateCharge: "Juros e multa",
  debtPayment: "Pagamento de dívida",
  recordedDebtPayment: "Pagamento de dívida já registrada",
};

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  pix: "Pix",
  cash: "Dinheiro",
  boleto: "Boleto",
  benefits: "Benefícios",
  bank_transfer: "Transferência bancária",
};

export function formatPaymentMethod(
  paymentMethod: PaymentMethod | null,
  origin?: TransactionOrigin,
) {
  if (origin === "accountBalanceAdjustment") return "Ajuste de saldo";
  return paymentMethod === null ? "Não se aplica" : paymentMethodLabels[paymentMethod];
}

export function formatPaymentMethodTable(
  paymentMethod: PaymentMethod | null,
  origin?: TransactionOrigin,
) {
  return paymentMethod === "bank_transfer"
    ? "Transf. bancária"
    : formatPaymentMethod(paymentMethod, origin);
}

export const recurrenceFrequencyLabels: Record<RecurrenceFrequency, string> = {
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

/** Cadence shown beside each name in the frequency list, so every option reads the same way. */
export const recurrenceFrequencyHints: Record<RecurrenceFrequency, string> = {
  weekly: "toda semana",
  biweekly: "a cada 14 dias",
  monthly: "todo mês",
  bimonthly: "a cada 2 meses",
  quarterly: "a cada 3 meses",
  semiannual: "a cada 6 meses",
  annual: "uma vez por ano",
};

export function formatInstallmentOption(count: number, option?: InstallmentOptionOutput) {
  if (!Number.isInteger(count) || count < 2) return "Selecione";
  if (!option) return `${count}x`;
  return option.minimumAmount === option.maximumAmount
    ? `${count}x de ${formatCurrency(option.maximumAmount)}`
    : `${count} parcelas · de ${formatCurrency(option.minimumAmount)} a ${formatCurrency(option.maximumAmount)}`;
}

export function getTransactionDateLabel(type: TransactionType, condition: TransactionCondition) {
  if (condition === "recurring") return "Início da recorrência";
  if (type === "income") return "Data do recebimento";
  if (type === "transfer") return "Data da transferência";
  return "Data da compra";
}

export function formatDate(value: string) {
  return formatDateInBrazil(dateOnlyToSafeInstant(value), {});
}

export function formatDateTime(value: string) {
  return formatDateInBrazil(new Date(value), {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function formatCompactDate(value: string) {
  return formatDateInBrazil(dateOnlyToSafeInstant(value), {
    weekday: "short",
    day: "2-digit",
    month: "short",
  })
    .replaceAll(".", "")
    .toLocaleLowerCase("pt-BR");
}

// A merged transfer moves money between the user's own accounts, so it carries no direction sign.
export function shouldShowPositiveSign(
  transaction: Pick<TransactionOutput, "type" | "transferLeg">,
  visibleAmount: number,
) {
  if (transaction.type === "transfer") return transaction.transferLeg === "destination";
  return transaction.type === "income" || visibleAmount > 0;
}

function slugifyUrlValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const transactionsExportFilePrefix = "lancamentos-";

export function labelTransactionExportFileName(fileName: string, label?: string) {
  const slug = label ? slugifyUrlValue(label) : "";
  if (!slug || !fileName.startsWith(transactionsExportFilePrefix)) return fileName;
  return `${transactionsExportFilePrefix}${slug}-${fileName.slice(transactionsExportFilePrefix.length)}`;
}

export function buildFilterSlugMap(items: Array<{ id: string; name: string }>) {
  const occurrences = new Map<string, number>();
  const idToSlug = new Map<string, string>();
  const slugToId = new Map<string, string>();

  for (const item of [...items].sort(
    (left, right) =>
      left.name.localeCompare(right.name, "pt-BR", { sensitivity: "base" }) ||
      left.id.localeCompare(right.id),
  )) {
    const base = slugifyUrlValue(item.name) || "sem-nome";
    let count = (occurrences.get(base) ?? 0) + 1;
    let slug = count === 1 ? base : `${base}-${count}`;
    while (slugToId.has(slug)) {
      count += 1;
      slug = `${base}-${count}`;
    }
    occurrences.set(base, count);
    idToSlug.set(item.id, slug);
    slugToId.set(slug, item.id);
  }

  return { idToSlug, slugToId };
}

export function parseFilterSlugs(value?: string) {
  return value?.split(",").filter(Boolean) ?? [];
}

export function serializeFilterSlugs(values: string[]) {
  return values.length ? values.join(",") : undefined;
}

const transactionMutationErrorMessages: Record<string, string> = {
  IMPORT_MATCH_STALE:
    "Um lançamento escolhido para conciliar mudou. Escolha a conta de novo para atualizar a lista.",
  INVALID_RECURRING_TRANSITION:
    "A recorrência mudou ou esta data não aceita a ação. Atualize a lista e confira a ocorrência.",
  RECURRING_OCCURRENCE_SETTLED:
    "Há uma baixa registrada nesta ocorrência ou nas próximas. Desfaça a baixa antes de pular, pausar ou encerrar.",
  RECURRING_END_DATE_SCOPE_UNSUPPORTED:
    "A data final deve ser aplicada às próximas ocorrências ou a toda a série.",
  SETTLEMENT_USE_ACTION:
    "Use a ação de pagar, receber ou desfazer a baixa na lista de lançamentos.",
  SETTLEMENT_REQUIRES_UNDO:
    "Desfaça a baixa antes de alterar os dados financeiros deste lançamento.",
  SETTLEMENT_ALREADY_CONFIRMED: "Este lançamento já foi confirmado. Atualize a lista.",
  SETTLEMENT_UNSUPPORTED: "Use o fluxo de pagamento correspondente a este lançamento.",
  BULK_CATEGORY_INCOMPATIBLE: "A categoria não combina com todos os lançamentos. Atualize a lista.",
  BULK_ACTION_UNSUPPORTED: "Alguns lançamentos não aceitam esta ação. Atualize a lista.",
  TAG_LIMIT_EXCEEDED: "Algum lançamento já atingiu o limite de etiquetas.",
  tag_not_found: "Etiqueta não encontrada. Atualize a lista.",
  SETTLEMENT_ACCOUNT_NOT_FOUND: "Escolha uma conta ativa para registrar a baixa.",
  INVALID_SETTLEMENT_AMOUNT: "Informe um valor maior que zero, com até duas casas decimais.",
  RECURRING_NO_FUTURE_OCCURRENCE: "Não há próximas ocorrências dentro da data final configurada.",
  SETTLEMENT_DATE_FUTURE: "A data do pagamento não pode estar no futuro.",
  LATE_CHARGE_REQUIRES_SINGLE: "Registre juros e multa em um lançamento por vez.",
  LATE_CHARGE_UNSUPPORTED: "Juros e multa valem só para despesas pagas por conta.",
  LATE_CHARGE_CATEGORY_INVALID: "Escolha uma categoria de despesa para os juros e a multa.",
  INVALID_LATE_CHARGE_AMOUNT:
    "Informe juros e multa maiores que zero, com até duas casas decimais.",
  validation_error: "Revise os campos destacados e tente novamente.",
  CARD_LIMIT_EXCEEDED: "O valor ultrapassa o limite disponível do cartão.",
  INSTALLMENT_AMOUNT_TOO_SMALL: "O valor é baixo demais para essa quantidade de parcelas.",
  INSUFFICIENT_TRANSFER_BALANCE:
    "O valor ultrapassa o saldo da conta de origem. Para registrar mesmo assim, ative “Permitir saldo negativo” na conta.",
  INVOICE_ALREADY_PAID: "A fatura selecionada já foi paga. Escolha outra fatura.",
  SOURCE_RECURRING_TRANSACTION_UNSUPPORTED:
    "Capturas e lançamentos compartilhados não podem virar recorrências. Escolha única ou parcelada.",
  PERSON_NOT_FOUND: "A pessoa selecionada não está mais disponível. Atualize a página.",
  SPLIT_PERSON_NOT_FOUND: "Uma das pessoas da divisão não está mais disponível. Revise a divisão.",
  CATEGORY_NOT_FOUND: "A categoria selecionada não está mais disponível. Escolha outra.",
  ACCOUNT_NOT_FOUND: "A conta selecionada não está mais disponível. Escolha outra.",
  SOURCE_ACCOUNT_NOT_FOUND: "A conta de origem não está mais disponível. Escolha outra.",
  DESTINATION_ACCOUNT_NOT_FOUND: "A conta de destino não está mais disponível. Escolha outra.",
  CARD_NOT_FOUND: "O cartão selecionado não está mais disponível. Escolha outro.",
  TRANSFER_ACCOUNTS_REQUIRED: "Selecione as contas de origem e destino.",
  RECURRING_SCHEDULE_SCOPE_UNSUPPORTED:
    "Para alterar a data ou frequência, escolha esta e as próximas ocorrências.",
  RECURRING_SCHEDULE_OVERLAPS_HISTORY:
    "Escolha uma data posterior à ocorrência anterior para preservar o histórico.",
  RECURRING_SCHEDULE_OUTSIDE_RANGE:
    "Escolha uma data dentro do período ativo ou pausado da recorrência.",
  RECURRING_RULE_CHANGED: "Esta recorrência mudou. Atualize a página e tente novamente.",
  external_expense_state_conflict:
    "Este lançamento compartilhado mudou ou já foi importado. Atualize a página.",
  external_expense_version_conflict:
    "Este lançamento compartilhado foi atualizado. Revise os dados mais recentes.",
  rate_limited: "Muitas tentativas em pouco tempo. Aguarde um minuto e tente novamente.",
};

export function getTransactionMutationErrorMessage(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return "Não foi possível concluir. Tente novamente em instantes.";
  }

  const code = error.code;
  return typeof code === "string" && Object.hasOwn(transactionMutationErrorMessages, code)
    ? transactionMutationErrorMessages[code]
    : "Não foi possível concluir. Tente novamente em instantes.";
}

/** Day headings only make sense while the list itself follows the dates. */
export function isSortedByDay(sort: TransactionSort = "recent") {
  return sort === "recent" || sort === "oldest";
}

/** The list loads at most this many of the transactions still to come, the nearest ones. */
export const upcomingTransactionsLimit = 100;

export function formatUpcomingCount(total: number) {
  if (total > upcomingTransactionsLimit)
    return `${upcomingTransactionsLimit} mais próximos de ${total}`;
  return total === 1 ? "1 lançamento" : `${total} lançamentos`;
}

/** Keep the visible shares of one purchase together without joining separate occurrences. */
export function groupTransactionRows<
  T extends Pick<
    TransactionOutput,
    "id" | "isDivided" | "allocation" | "recordId" | "recurringRuleId" | "purchaseDate"
  >,
>(transactions: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const transaction of transactions) {
    const sharedKey =
      transaction.isDivided && transaction.allocation
        ? transaction.recordId
          ? `record:${transaction.recordId}`
          : transaction.recurringRuleId
            ? `occurrence:${transaction.recurringRuleId}:${transaction.purchaseDate}`
            : null
        : null;
    const key = sharedKey ?? `row:${transaction.id}`;
    const group = groups.get(key);
    if (group) group.push(transaction);
    else groups.set(key, [transaction]);
  }
  return [...groups.values()].flatMap((group) =>
    group.map((transaction, index) => ({
      transaction,
      splitConnector:
        group.length < 2
          ? null
          : index === 0
            ? ("start" as const)
            : index === group.length - 1
              ? ("end" as const)
              : ("middle" as const),
    })),
  );
}

export function getTransactionSettlementLabel(
  transaction: Pick<TransactionOutput, "type" | "isSettled" | "paymentMethod">,
) {
  if (transaction.paymentMethod === "credit_card" || transaction.isSettled === null)
    return "Pagamento pela fatura";
  if (!transaction.isSettled) return "Em aberto";
  return transaction.type === "income"
    ? "Recebido"
    : transaction.type === "transfer"
      ? "Realizada"
      : "Pago";
}

/** Short status for dense lists and the transactions table "Situação" column. */
export function getTransactionSettlementShortLabel(
  transaction: Pick<TransactionOutput, "type" | "isSettled" | "paymentMethod">,
) {
  if (transaction.paymentMethod === "credit_card" || transaction.isSettled === null)
    return "Na fatura";
  return getTransactionSettlementLabel(transaction);
}

export function formatTransactionSettlementSummary(
  transaction: Pick<
    TransactionOutput,
    "type" | "isSettled" | "paymentMethod" | "settledDate" | "dueDate"
  >,
) {
  const label = getTransactionSettlementLabel(transaction);
  if (transaction.paymentMethod === "credit_card" || transaction.isSettled === null) return label;
  if (transaction.isSettled)
    return transaction.settledDate ? `${label} em ${formatDate(transaction.settledDate)}` : label;
  return transaction.dueDate ? `${label} · vence em ${formatDate(transaction.dueDate)}` : label;
}

export function formatTransactionConditionSummary(
  transaction: Pick<
    TransactionOutput,
    "condition" | "currentInstallment" | "installmentCount" | "recurrenceFrequency"
  >,
) {
  if (
    transaction.condition === "installment" &&
    transaction.currentInstallment !== null &&
    transaction.installmentCount !== null
  )
    return `Parcela ${transaction.currentInstallment} de ${transaction.installmentCount}`;
  if (transaction.condition === "recurring" && transaction.recurrenceFrequency)
    return `${transactionConditionLabels.recurring} · ${recurrenceFrequencyLabels[transaction.recurrenceFrequency]}`;
  return transactionConditionLabels[transaction.condition];
}

export function getTransactionSettlementAction(
  transaction: Pick<TransactionOutput, "type" | "isSettled">,
) {
  if (transaction.isSettled)
    return transaction.type === "income"
      ? "Desfazer recebimento"
      : transaction.type === "transfer"
        ? "Desfazer confirmação"
        : "Desfazer pagamento";
  return transaction.type === "income"
    ? "Registrar recebimento"
    : transaction.type === "transfer"
      ? "Confirmar transferência"
      : "Registrar pagamento";
}

export function formatTransactionFilterDate(value: string) {
  if (!isValidIsoDate(value)) return value;
  return formatDateInBrazil(dateOnlyToSafeInstant(value), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export type BulkTransactionSelection = {
  ids: string[];
  transactions: TransactionOutput[];
  skippedCount: number;
};

/**
 * Resolves the persisted records an action can reach. Recurring occurrences have no record yet
 * and split shares repeat their record, so both are collapsed before counting what was skipped.
 */
export function selectBulkTransactionIds(
  transactions: readonly TransactionOutput[],
  accepts: (target: BulkTransactionTarget) => boolean,
): BulkTransactionSelection {
  const records = new Map<string, TransactionOutput | null>();
  for (const transaction of transactions) {
    records.set(
      transaction.recordId ?? `occurrence:${transaction.id}`,
      transaction.recordId ? transaction : null,
    );
  }
  const ids: string[] = [];
  const accepted: TransactionOutput[] = [];
  for (const [recordId, transaction] of records) {
    if (
      transaction &&
      accepts({
        origin: transaction.origin,
        type: transaction.type,
        paymentMethod: transaction.paymentMethod,
        cardId: transaction.cardId,
        isSettled: transaction.isSettled,
        refundedAmount: transaction.refundedAmount,
      })
    ) {
      ids.push(recordId);
      accepted.push(transaction);
    }
  }
  return { ids, transactions: accepted, skippedCount: records.size - ids.length };
}

export function formatBulkTransactionResult(
  action: "categorized" | "renamed" | "tagged" | "untagged" | "deleted" | "settled" | "unsettled",
  selection: BulkTransactionSelection,
) {
  const count = selection.ids.length;
  const plural = count === 1 ? "" : "s";
  const subject = `${count} lançamento${plural}`;
  const title = {
    categorized: `${subject} categorizado${plural}`,
    renamed: `${subject} renomeado${plural}`,
    tagged: `Etiqueta adicionada a ${subject}`,
    untagged: `Etiqueta removida de ${subject}`,
    deleted: `${subject} removido${plural}`,
    settled: `${subject} marcado${plural} como pago${plural}`,
    unsettled: `${subject} marcado${plural} em aberto`,
  }[action];
  if (!selection.skippedCount) return { title };
  return {
    title,
    description: `${selection.skippedCount} ignorado${selection.skippedCount === 1 ? "" : "s"}: recorrentes, gerados pelo sistema ou incompatíveis com a ação.`,
  };
}

export type BulkTransactionActionKey =
  | "settle"
  | "unsettle"
  | "categorize"
  | "tag"
  | "rename"
  | "delete";

const bulkTransactionActionCopy: Record<
  BulkTransactionActionKey,
  { label: string; unavailable: string }
> = {
  settle: {
    label: "Marcar como pago",
    unavailable: "Nenhum selecionado está em aberto fora de cartão",
  },
  unsettle: { label: "Marcar em aberto", unavailable: "Nenhum selecionado está pago" },
  categorize: { label: "Categoria", unavailable: "Nenhum selecionado aceita outra categoria" },
  tag: { label: "Etiquetas", unavailable: "Nenhum selecionado aceita etiquetas" },
  rename: { label: "Descrição", unavailable: "Nenhum selecionado aceita outra descrição" },
  delete: { label: "Excluir", unavailable: "Nenhum selecionado pode ser excluído" },
};

/** Explains how far a bulk action reaches before the user commits to it. */
export function describeBulkTransactionAction(
  action: BulkTransactionActionKey,
  availability: { count: number; total: number },
) {
  const copy = bulkTransactionActionCopy[action];
  const available = availability.count > 0;
  return {
    available,
    label: copy.label,
    unavailableReason: copy.unavailable,
    hint: !available
      ? `${copy.label} · ${copy.unavailable.toLocaleLowerCase("pt-BR")}`
      : availability.count < availability.total
        ? `${copy.label} · ${availability.count} de ${availability.total}`
        : copy.label,
  };
}

/** One sentence with what the import created, recognised and left out. */
export function describeImportResult(
  result: Pick<TransactionImportResult, "imported" | "skipped" | "reconciled" | "settled">,
) {
  const parts = [
    result.imported === 1 ? "1 lançamento importado" : `${result.imported} lançamentos importados`,
  ];
  if (result.reconciled)
    parts.push(
      result.reconciled === 1
        ? "1 conciliado com lançamento existente"
        : `${result.reconciled} conciliados com lançamentos existentes`,
    );
  if (result.settled)
    parts.push(result.settled === 1 ? "1 efetivado" : `${result.settled} efetivados`);
  if (result.skipped)
    parts.push(
      result.skipped === 1
        ? "1 já importado ignorado"
        : `${result.skipped} já importados ignorados`,
    );
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;
}

/** The suggested category for interest and fines, when the user still has it. */
export function getDefaultLateChargeCategoryId(categories: CategoryOutput[]) {
  return (
    categories.find(
      (category) =>
        category.type === "expense" &&
        !category.isSystem &&
        !category.parentId &&
        category.name.trim().toLocaleLowerCase("pt-BR") ===
          lateChargeCategoryName.toLocaleLowerCase("pt-BR"),
    )?.id ?? ""
  );
}

export function formatDaysPaidLate(days: number) {
  return days === 1 ? "Pago com 1 dia de atraso." : `Pago com ${days} dias de atraso.`;
}

/**
 * Whether a row in the phone list can be swiped to settle: an open, regular transaction whose
 * payment the person controls (not a card purchase, an invoice payment, a balance adjustment or a
 * line the system generates). Settled rows are undone from their details, never by a swipe.
 */
export function canSettleBySwipe(
  transaction: Pick<
    TransactionOutput,
    "categoryName" | "isSettled" | "origin" | "paymentMethod" | "recordId" | "recurringRuleId"
  >,
) {
  if (transaction.isSettled !== false) return false;
  if (transaction.paymentMethod === null || transaction.paymentMethod === "credit_card")
    return false;
  if (transaction.origin !== "regular") return false;
  if (
    transaction.categoryName === invoicePaymentCategoryName ||
    transaction.categoryName === balanceAdjustmentCategoryName
  ) {
    return false;
  }
  return transaction.recordId !== null || transaction.recurringRuleId !== null;
}

/** Short verb shown in the strip a swipe reveals. */
export function getSwipeSettleLabel(transaction: Pick<TransactionOutput, "type">) {
  return transaction.type === "income"
    ? "Receber"
    : transaction.type === "transfer"
      ? "Confirmar"
      : "Pagar";
}
