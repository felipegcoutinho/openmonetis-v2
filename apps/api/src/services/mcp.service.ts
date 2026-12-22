import { getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import { ListCategoryTrendsQuerySchema } from "@openmonetis/validators/category-trends";
import {
  McpAccountsAndCardsOutputSchema,
  McpBudgetsAndGoalsOutputSchema,
  type McpCompareCategorySpendingInput,
  McpCompareCategorySpendingOutputSchema,
  McpMonthOverviewOutputSchema,
  McpPaymentsDueOutputSchema,
  type McpPeriodInput,
  McpReferenceDataOutputSchema,
  type McpSearchTransactionsInput,
  McpSearchTransactionsOutputSchema,
} from "@openmonetis/validators/mcp";
import { ListTransactionsQuerySchema } from "@openmonetis/validators/transactions";
import { badRequest } from "../utils/errors";
import type { AccountsService } from "./accounts.service";
import type { BillsService } from "./bills.service";
import type { BudgetsService } from "./budgets.service";
import type { CardsService } from "./cards.service";
import type { CategoriesService } from "./categories.service";
import type { CategoryTrendsService } from "./category-trends.service";
import type { DashboardService } from "./dashboard.service";
import type { GoalsService } from "./goals.service";
import type { InvoicesService } from "./invoices.service";
import type { PeopleService } from "./people.service";
import type { TagsService } from "./tags.service";
import type { TransactionsService } from "./transactions.service";

export type McpServiceDependencies = {
  accounts: Pick<AccountsService, "list">;
  bills: Pick<BillsService, "get">;
  budgets: Pick<BudgetsService, "list">;
  cards: Pick<CardsService, "list">;
  categories: Pick<CategoriesService, "list">;
  categoryTrends: Pick<CategoryTrendsService, "list">;
  dashboard: Pick<DashboardService, "getSnapshot">;
  goals: Pick<GoalsService, "list">;
  invoices: Pick<InvoicesService, "get">;
  people: Pick<PeopleService, "list">;
  tags: Pick<TagsService, "list">;
  transactions: Pick<TransactionsService, "listTransactionEntries">;
};

type QuerySchema<T> = {
  safeParse(
    value: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: readonly { message: string }[] } };
};

/** Applies the same query rules as the HTTP route, so both reject the same combinations. */
function parseQuery<T>(schema: QuerySchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw badRequest(result.error.issues[0]?.message ?? "Invalid filters", "validation_error");
}

type TransactionEntry = Awaited<
  ReturnType<TransactionsService["listTransactionEntries"]>
>["items"][number];

/**
 * A divided purchase comes as one entry per person, each carrying its share in `allocation`.
 * The model reads the share as the entry itself, so the items of a card add up to its invoice.
 * They do not add up to the spending of a month, which get_month_overview answers: the list also
 * has other people's shares and invoice payments.
 */
function toPersonShare(entry: TransactionEntry) {
  const { allocation } = entry;
  return {
    ...entry,
    purchaseAmount: entry.amount,
    ...(allocation && {
      amount: allocation.amount,
      personId: allocation.personId,
      personName: allocation.personName,
    }),
  };
}

/** Read-only use cases behind the MCP tools: existing services, reduced to what a model needs. */
export function createMcpService(services: McpServiceDependencies) {
  return {
    async getMonthOverview(
      userId: string,
      { period = getCurrentPeriodInBrazil() }: McpPeriodInput,
    ) {
      const snapshot = await services.dashboard.getSnapshot(period, userId);
      return McpMonthOverviewOutputSchema.parse({
        metrics: snapshot.metrics,
        totalAccountBalance: snapshot.accounts.totalBalance,
        paymentStatus: snapshot.paymentStatus,
        incomeByCategory: snapshot.categoryBreakdown.income,
        expensesByCategory: snapshot.categoryBreakdown.expensesBeforeCredits,
        expenseCreditsByCategory: snapshot.categoryBreakdown.expenseCredits,
      });
    },

    async searchTransactions(userId: string, input: McpSearchTransactionsInput) {
      const { text, categoryIds, personIds, tagIds, accountIds, cardIds, ...filters } = input;
      const query = parseQuery(ListTransactionsQuerySchema, {
        ...filters,
        q: text,
        categoryIds: categoryIds?.join(","),
        personIds: personIds?.join(","),
        tagIds: tagIds?.join(","),
        accountIds: accountIds?.join(","),
        cardIds: cardIds?.join(","),
      });
      const result = await services.transactions.listTransactionEntries(userId, query);
      return McpSearchTransactionsOutputSchema.parse({
        ...result,
        items: result.items.map(toPersonShare),
      });
    },

    async listAccountsAndCards(
      userId: string,
      { period = getCurrentPeriodInBrazil() }: McpPeriodInput,
    ) {
      const [accounts, cards] = await Promise.all([
        services.accounts.list(userId, period),
        services.cards.list(userId, period),
      ]);
      return McpAccountsAndCardsOutputSchema.parse({
        period,
        accounts,
        cards: cards.map((card) => ({ ...card, invoice: card.invoiceSummary })),
      });
    },

    async getPaymentsDue(userId: string, { period = getCurrentPeriodInBrazil() }: McpPeriodInput) {
      const [bills, invoices] = await Promise.all([
        services.bills.get(period, userId),
        services.invoices.get(period, userId),
      ]);
      return McpPaymentsDueOutputSchema.parse({ period, bills, invoices });
    },

    async getBudgetsAndGoals(
      userId: string,
      { period = getCurrentPeriodInBrazil() }: McpPeriodInput,
    ) {
      const [budgets, goals] = await Promise.all([
        services.budgets.list(userId, { period }),
        services.goals.list(userId),
      ]);
      return McpBudgetsAndGoalsOutputSchema.parse({ budgets, goals });
    },

    async compareCategorySpending(userId: string, input: McpCompareCategorySpendingInput) {
      const query = parseQuery(ListCategoryTrendsQuerySchema, {
        ...input,
        categoryIds: input.categoryIds?.join(","),
      });
      return McpCompareCategorySpendingOutputSchema.parse(
        await services.categoryTrends.list(userId, query),
      );
    },

    async listReferenceData(userId: string) {
      const [categories, people, tags] = await Promise.all([
        services.categories.list(userId),
        services.people.list(userId),
        services.tags.list(userId),
      ]);
      return McpReferenceDataOutputSchema.parse({ categories, people, tags });
    },
  };
}

export type McpService = ReturnType<typeof createMcpService>;
