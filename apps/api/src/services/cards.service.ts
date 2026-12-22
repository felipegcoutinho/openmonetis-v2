import {
  type CardBrand,
  type CardClosingOffsetMode,
  type CardClosingRuleType,
  type CardStatus,
  calculateCardCycleSpending,
  calculateCardInvoiceHistory,
  calculateCardInvoiceSummary,
  compareCardCycleSpending,
  compareCardCycleSpendingByPerson,
  createCardDraft,
  listCoveredInvoicePeriods,
  resolveCardClosingRule,
} from "@openmonetis/domain/cards";
import {
  type DueDateRulesReader,
  emptyDueDateRulesReader,
} from "@openmonetis/domain/due-date-rules";
import {
  addMonthsToPeriod,
  deriveTransactionPeriod,
  getPeriodEndDate,
  listInvoicePurchasePeriods,
  listRecurrenceDatesInPeriod,
  type PaymentMethod,
  type RecurrenceFrequency,
} from "@openmonetis/domain/transactions";
import { getCurrentDateInBrazil, getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import type {
  CardOutput,
  CreateCardInput,
  ReplaceCardInput,
  UpdateCardInput,
} from "@openmonetis/validators/cards";
import { conflict, notFound } from "../utils/errors";

type CardRecord = {
  id: string;
  userId: string;
  accountId: string;
  name: string;
  brand: CardBrand;
  status: CardStatus;
  closingDay: number | null;
  closingRuleType: CardClosingRuleType;
  closingOffsetDays: number | null;
  closingOffsetMode: CardClosingOffsetMode | null;
  closingDayPurchasesNextInvoice: boolean;
  dueDay: number;
  limit: string;
  logo: string | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type CardCreateRecord = Omit<CardRecord, "id" | "createdAt" | "updatedAt">;
type CardUpdateRecord = Partial<Omit<CardCreateRecord, "userId">>;

type DeleteCardResult =
  | { status: "active" }
  | { status: "deleted"; id: string }
  | { status: "not_found" };

/** One person's part of a purchase split between people. */
type CardMovementShareRecord = { personId: string; amount: string };

type CardMovementRecord = {
  cardId: string | null;
  personId: string;
  period: string;
  amount: string;
  purchaseDate: string;
  /** Present when the purchase is split between people; the totals still use `amount`. */
  shares?: CardMovementShareRecord[] | null;
};

type CardInvoiceStateRecord = {
  cardId: string;
  period: string;
  paymentStatus: "pending" | "paid";
  closingDate: string | null;
  dueDate: string | null;
  originalDueDate?: string | null;
  dueDateRuleExcluded?: boolean;
  dueDateAdjustment?: import("@openmonetis/domain/due-date-rules").DueDateAdjustmentDetails | null;
  datesCustomized: boolean;
};

type CardInvoicePaymentRecord = {
  id: string;
  cardId: string;
  period: string;
  amount: string;
  paidAt: string;
};

type CardRecurringRuleRecord = {
  id: string;
  cardId: string | null;
  personId: string;
  amount: string;
  anchorDate: string;
  startDate: string;
  endDate?: string | null;
  frequency: RecurrenceFrequency;
  paymentMethod: PaymentMethod;
  dueDate: string | null;
  closingDay: number | null;
  closingRuleType: CardClosingRuleType;
  closingOffsetDays: number | null;
  closingOffsetMode: CardClosingOffsetMode | null;
  closingDayPurchasesNextInvoice: boolean;
  dueDay: number;
  shares?: CardMovementShareRecord[] | null;
};

export type CardsRepository = {
  accountExistsForUser(accountId: string, userId: string): Promise<boolean>;
  insert(data: CardCreateRecord): Promise<CardRecord>;
  deleteInactiveForUser(id: string, userId: string): Promise<DeleteCardResult>;
  listByUser(userId: string): Promise<CardRecord[]>;
  findByIdForUser(id: string, userId: string): Promise<CardRecord | null>;
  updateForUser(id: string, userId: string, data: CardUpdateRecord): Promise<CardRecord | null>;
  listMovementsByUser(userId: string, cardId?: string): Promise<CardMovementRecord[]>;
  listInvoiceStatesByUser(userId: string, cardId?: string): Promise<CardInvoiceStateRecord[]>;
  listInvoicePaymentsByUser(userId: string, cardId?: string): Promise<CardInvoicePaymentRecord[]>;
  listActiveRecurringRulesThroughPeriod(
    userId: string,
    periodEnd: Date,
    cardId?: string,
  ): Promise<CardRecurringRuleRecord[]>;
};

function toCardOutput(
  card: CardRecord,
  invoiceSummary: CardOutput["invoiceSummary"],
  cycleSpending: CardOutput["cycleSpending"],
): CardOutput {
  return {
    id: card.id,
    accountId: card.accountId,
    name: card.name,
    brand: card.brand,
    closingDayPurchasesNextInvoice: card.closingDayPurchasesNextInvoice,
    status: card.status,
    closingDay: card.closingDay,
    closingRuleType: card.closingRuleType,
    closingOffsetDays: card.closingOffsetDays,
    closingOffsetMode: card.closingOffsetMode,
    dueDay: card.dueDay,
    limit: Number(card.limit),
    logo: card.logo,
    note: card.note,
    invoiceSummary,
    cycleSpending,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

function toInvoicePaymentSummaries(payments: CardInvoicePaymentRecord[], period: string) {
  return payments
    .filter((payment) => payment.period === period)
    .map((payment) => ({ id: payment.id, amount: Number(payment.amount), paidAt: payment.paidAt }));
}

export function createCardsService(
  repository: CardsRepository,
  getToday: () => string = getCurrentDateInBrazil,
  dueDateRules: DueDateRulesReader = emptyDueDateRulesReader,
) {
  async function assertAccountOwnership(accountId: string, userId: string) {
    if (!(await repository.accountExistsForUser(accountId, userId))) {
      throw notFound("Account not found", "account_not_found");
    }
  }

  async function summarizeCards(cards: CardRecord[], userId: string, period: string) {
    if (!cards.length) return [];
    const dueDateRuleVersions = await dueDateRules.listVersions(userId);
    const cardId = cards.length === 1 ? cards[0]?.id : undefined;
    const [persistedMovements, invoiceStates, invoicePayments, recurringRules] = await Promise.all([
      repository.listMovementsByUser(userId, cardId),
      repository.listInvoiceStatesByUser(userId, cardId),
      repository.listInvoicePaymentsByUser(userId, cardId),
      repository.listActiveRecurringRulesThroughPeriod(userId, getPeriodEndDate(period), cardId),
    ]);
    const movements = [
      ...persistedMovements,
      ...expandRecurringInvoiceMovements(recurringRules, [period]),
    ];
    const movementsByCard = new Map<string, CardMovementRecord[]>();
    const statesByCard = new Map<string, CardInvoiceStateRecord[]>();

    for (const movement of movements) {
      if (!movement.cardId) continue;
      const cardMovements = movementsByCard.get(movement.cardId) ?? [];
      cardMovements.push(movement);
      movementsByCard.set(movement.cardId, cardMovements);
    }
    for (const state of invoiceStates) {
      const cardStates = statesByCard.get(state.cardId) ?? [];
      cardStates.push(state);
      statesByCard.set(state.cardId, cardStates);
    }

    return cards.map((card) => {
      const states = statesByCard.get(card.id) ?? [];
      const cardMovements = movementsByCard.get(card.id) ?? [];
      const payments = invoicePayments.filter((payment) => payment.cardId === card.id);
      const paidPeriods = states
        .filter((state) => state.paymentStatus === "paid")
        .map((state) => state.period);
      const summarizeInvoice = (invoicePeriod: string) => {
        const invoiceState = states.find((state) => state.period === invoicePeriod);
        return calculateCardInvoiceSummary({
          period: invoicePeriod,
          cardId: card.id,
          dueDateRuleVersions,
          persistedOriginalDueDate: invoiceState?.originalDueDate,
          persistedDueDateAdjustment: invoiceState?.dueDateAdjustment,
          dueDateRuleExcluded: invoiceState?.dueDateRuleExcluded,
          limit: Number(card.limit),
          closingDay: card.closingDay,
          closingRule: resolveCardClosingRule(card),
          dueDay: card.dueDay,
          today: getToday(),
          paymentStatus: invoiceState?.paymentStatus ?? "pending",
          persistedClosingDate: invoiceState?.closingDate,
          persistedDueDate: invoiceState?.dueDate,
          datesCustomized: invoiceState?.datesCustomized ?? false,
          hasPayments: payments.some((payment) => payment.period === invoicePeriod),
          paidPeriods,
          movements: cardMovements.map((movement) => ({
            period: movement.period,
            amount: Number(movement.amount),
          })),
          payments: payments.map((payment) => ({
            period: payment.period,
            amount: Number(payment.amount),
          })),
        });
      };
      const invoiceSummary = {
        ...summarizeInvoice(period),
        payments: toInvoicePaymentSummaries(payments, period),
      };
      const previousPeriod = addMonthsToPeriod(period, -1);
      const previousInvoiceSummary = summarizeInvoice(previousPeriod);
      const toCycleMovements = (invoiceMovements: CardMovementRecord[], invoicePeriod: string) =>
        invoiceMovements
          .filter((movement) => movement.period === invoicePeriod)
          .map((movement) => ({
            personId: movement.personId,
            purchaseDate: movement.purchaseDate,
            amount: Number(movement.amount),
            shares: movement.shares?.map((share) => ({
              personId: share.personId,
              amount: Number(share.amount),
            })),
          }));
      const currentCycleInput = {
        previousClosingDate: previousInvoiceSummary.closingDate,
        closingDate: invoiceSummary.closingDate,
        movements: toCycleMovements(cardMovements, period),
      };
      // Recurring purchases are expanded apart so the previous cycle never leaks into the
      // current invoice's limit and summary.
      const previousCycleInput = {
        previousClosingDate: summarizeInvoice(addMonthsToPeriod(period, -2)).closingDate,
        closingDate: previousInvoiceSummary.closingDate,
        movements: toCycleMovements(
          [
            ...persistedMovements.filter((movement) => movement.cardId === card.id),
            ...expandRecurringInvoiceMovements(
              recurringRules.filter((rule) => rule.cardId === card.id),
              [previousPeriod],
            ),
          ],
          previousPeriod,
        ),
      };
      const currentCycle = calculateCardCycleSpending(currentCycleInput);
      const { daily, comparison } = compareCardCycleSpending({
        current: currentCycle,
        previous: calculateCardCycleSpending(previousCycleInput),
        today: getToday(),
      });
      const peopleComparisons = compareCardCycleSpendingByPerson({
        current: currentCycleInput,
        previous: previousCycleInput,
        today: getToday(),
      });
      return toCardOutput(card, invoiceSummary, {
        ...currentCycle,
        comparison,
        peopleComparisons,
        daily,
      });
    });
  }

  async function summarizeCard(card: CardRecord, userId: string, period: string) {
    const [output] = await summarizeCards([card], userId, period);
    return output as CardOutput;
  }

  return {
    async create(input: CreateCardInput, userId: string) {
      await assertAccountOwnership(input.accountId, userId);
      const card = await repository.insert(
        createCardDraft({
          ...input,
          userId,
          closingDayPurchasesNextInvoice: input.closingDayPurchasesNextInvoice ?? false,
          ...normalizeClosingConfiguration(input),
          logo: input.logo ?? null,
          note: input.note ?? null,
        }),
      );
      return summarizeCard(card, userId, getCurrentPeriodInBrazil());
    },

    async list(userId: string, period = getCurrentPeriodInBrazil()) {
      return summarizeCards(await repository.listByUser(userId), userId, period);
    },

    async get(id: string, userId: string, period = getCurrentPeriodInBrazil()) {
      const card = await repository.findByIdForUser(id, userId);
      if (!card) throw notFound("Card not found", "card_not_found");
      return summarizeCard(card, userId, period);
    },

    async history(id: string, userId: string, period = getCurrentPeriodInBrazil()) {
      const card = await repository.findByIdForUser(id, userId);
      if (!card) throw notFound("Card not found", "card_not_found");
      const periods = Array.from({ length: 12 }, (_, index) =>
        addMonthsToPeriod(period, index - 11),
      );
      const [persistedMovements, recurringRules] = await Promise.all([
        repository.listMovementsByUser(userId, id),
        repository.listActiveRecurringRulesThroughPeriod(userId, getPeriodEndDate(period), id),
      ]);
      const movements = [
        ...persistedMovements,
        ...expandRecurringInvoiceMovements(recurringRules, periods),
      ];
      return {
        items: calculateCardInvoiceHistory(
          movements.map((movement) => ({
            period: movement.period,
            amount: Number(movement.amount),
          })),
          periods,
        ),
      };
    },

    /** Invoices stored as pending whose payments already cover them, recurring purchases included. */
    async listCoveredInvoices(userId: string) {
      const [states, allPayments] = await Promise.all([
        repository.listInvoiceStatesByUser(userId),
        repository.listInvoicePaymentsByUser(userId),
      ]);
      const paidInvoices = new Set(
        states
          .filter((state) => state.paymentStatus === "paid")
          .map((state) => `${state.cardId}:${state.period}`),
      );
      const payments = allPayments.filter(
        (payment) => !paidInvoices.has(`${payment.cardId}:${payment.period}`),
      );
      const periods = [...new Set(payments.map((payment) => payment.period))].sort();
      const lastPeriod = periods.at(-1);
      if (!lastPeriod) return [];

      const [persistedMovements, recurringRules] = await Promise.all([
        repository.listMovementsByUser(userId),
        repository.listActiveRecurringRulesThroughPeriod(userId, getPeriodEndDate(lastPeriod)),
      ]);
      const movements = [
        ...persistedMovements,
        ...expandRecurringInvoiceMovements(recurringRules, periods),
      ];
      const toInvoiceMovement = (item: { period: string; amount: string }) => ({
        period: item.period,
        amount: Number(item.amount),
      });
      return [...new Set(payments.map((payment) => payment.cardId))].flatMap((cardId) =>
        listCoveredInvoicePeriods({
          movements: movements.filter((item) => item.cardId === cardId).map(toInvoiceMovement),
          payments: payments.filter((item) => item.cardId === cardId).map(toInvoiceMovement),
        }).map((period) => ({ cardId, period })),
      );
    },

    async quoteInvoicePeriod(id: string, userId: string, purchaseDate: string) {
      const card = await repository.findByIdForUser(id, userId);
      if (!card) throw notFound("Card not found", "card_not_found");
      return {
        period: deriveTransactionPeriod({
          paymentMethod: "credit_card",
          purchaseDate,
          card: {
            closingDay: card.closingDay,
            closingRule: resolveCardClosingRule(card),
            dueDay: card.dueDay,
          },
        }),
      };
    },

    async replace(id: string, userId: string, input: ReplaceCardInput) {
      await assertAccountOwnership(input.accountId, userId);
      const card = await repository.updateForUser(id, userId, {
        ...input,
        ...normalizeClosingConfiguration(input),
        closingDayPurchasesNextInvoice: input.closingDayPurchasesNextInvoice ?? false,
        name: input.name.trim(),
        logo: input.logo?.trim() || null,
        note: input.note?.trim() || null,
        limit: input.limit.toFixed(2),
      });
      if (!card) throw notFound("Card not found", "card_not_found");
      return summarizeCard(card, userId, getCurrentPeriodInBrazil());
    },

    async update(id: string, userId: string, input: UpdateCardInput) {
      if (input.accountId !== undefined) await assertAccountOwnership(input.accountId, userId);
      const current = await repository.findByIdForUser(id, userId);
      if (!current) throw notFound("Card not found", "card_not_found");
      const values: CardUpdateRecord = {};
      if (input.accountId !== undefined) values.accountId = input.accountId;
      if (input.name !== undefined) values.name = input.name.trim();
      if (input.brand !== undefined) values.brand = input.brand;
      if (input.closingDayPurchasesNextInvoice !== undefined) {
        values.closingDayPurchasesNextInvoice = input.closingDayPurchasesNextInvoice;
      }
      if (input.status !== undefined) values.status = input.status;
      if (
        input.closingDay !== undefined ||
        input.closingRuleType !== undefined ||
        input.closingOffsetDays !== undefined ||
        input.closingOffsetMode !== undefined
      ) {
        Object.assign(
          values,
          normalizeClosingConfiguration({
            closingRuleType: input.closingRuleType ?? current.closingRuleType,
            closingDay: input.closingDay ?? current.closingDay,
            closingOffsetDays: input.closingOffsetDays ?? current.closingOffsetDays,
            closingOffsetMode: input.closingOffsetMode ?? current.closingOffsetMode,
          }),
        );
      }
      if (input.dueDay !== undefined) values.dueDay = input.dueDay;
      if (input.limit !== undefined) values.limit = input.limit.toFixed(2);
      if (input.logo !== undefined) values.logo = input.logo?.trim() || null;
      if (input.note !== undefined) values.note = input.note?.trim() || null;
      const card = await repository.updateForUser(id, userId, values);
      if (!card) throw notFound("Card not found", "card_not_found");
      return summarizeCard(card, userId, getCurrentPeriodInBrazil());
    },

    async remove(id: string, userId: string) {
      const result = await repository.deleteInactiveForUser(id, userId);

      if (result.status === "not_found") {
        throw notFound("Card not found", "card_not_found");
      }
      if (result.status === "active") {
        throw conflict("Only inactive cards can be permanently deleted", "card_must_be_inactive");
      }

      return { id: result.id };
    },
  };
}

function normalizeClosingConfiguration(input: {
  closingRuleType: CardClosingRuleType;
  closingDay?: number | null;
  closingOffsetDays?: number | null;
  closingOffsetMode?: CardClosingOffsetMode | null;
}) {
  return input.closingRuleType === "daysBeforeDue"
    ? {
        closingRuleType: input.closingRuleType,
        closingDay: null,
        closingOffsetDays: input.closingOffsetDays ?? 1,
        closingOffsetMode: input.closingOffsetMode ?? "calendarDays",
      }
    : {
        closingRuleType: input.closingRuleType,
        closingDay: input.closingDay ?? 1,
        closingOffsetDays: null,
        closingOffsetMode: null,
      };
}

export type CardsService = ReturnType<typeof createCardsService>;

function expandRecurringInvoiceMovements(
  rules: CardRecurringRuleRecord[],
  invoicePeriods: string[],
): CardMovementRecord[] {
  return rules.flatMap((rule) =>
    invoicePeriods.flatMap((invoicePeriod) =>
      listInvoicePurchasePeriods(invoicePeriod).flatMap((purchasePeriod) =>
        listRecurrenceDatesInPeriod({
          anchorDate: rule.anchorDate,
          startDate: rule.startDate,
          endDate: rule.endDate,
          frequency: rule.frequency,
          period: purchasePeriod,
        }).flatMap((purchaseDate) =>
          deriveTransactionPeriod({
            paymentMethod: rule.paymentMethod,
            purchaseDate,
            dueDate: rule.dueDate,
            card: {
              closingDay: rule.closingDay,
              closingRule: resolveCardClosingRule(rule),
              dueDay: rule.dueDay,
            },
          }) === invoicePeriod
            ? [
                {
                  cardId: rule.cardId,
                  personId: rule.personId,
                  period: invoicePeriod,
                  amount: rule.amount,
                  purchaseDate,
                  shares: rule.shares,
                },
              ]
            : [],
        ),
      ),
    ),
  );
}

export type CoveredInvoicesReader = Pick<
  ReturnType<typeof createCardsService>,
  "listCoveredInvoices"
>;

export const emptyCoveredInvoicesReader: CoveredInvoicesReader = {
  listCoveredInvoices: async () => [],
};
