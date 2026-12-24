import { z } from "@hono/zod-openapi";
import { paymentMethods, transactionTypes } from "@openmonetis/domain/transactions";
import { AccountOutputSchema, AccountPeriodSummarySchema } from "./accounts";
import { DashboardBillSchema, DashboardBillsOutputSchema } from "./bills";
import { BudgetOutputSchema, BudgetOverviewOutputSchema } from "./budgets";
import { CardInvoiceSummarySchema, CardOutputSchema } from "./cards";
import { CategoryOutputSchema } from "./categories";
import {
  CategoryTrendCategoryOutputSchema,
  CategoryTrendsSummaryOutputSchema,
  CategoryTrendValueOutputSchema,
} from "./category-trends";
import {
  DashboardAccountsOutputSchema,
  DashboardCategoryBreakdownOutputSchema,
  DashboardMetricsOutputSchema,
  DashboardPaymentStatusOutputSchema,
} from "./dashboard";
import { DateInputSchema, PeriodInputSchema } from "./date-range";
import { GoalOutputSchema } from "./goals";
import { DashboardInvoiceSchema, DashboardInvoicesOutputSchema } from "./invoices";
import { PersonOutputSchema } from "./people";
import { TagOutputSchema } from "./tags";
import {
  PaginatedTransactionsOutputSchema,
  TransactionOutputSchema,
  transactionSorts,
} from "./transactions";

const periodSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

function optionalPeriodSchema(meaning: string) {
  return PeriodInputSchema.optional().describe(
    `${meaning}, as YYYY-MM. Defaults to the current month in Brazil.`,
  );
}

const amountFilterSchema = z.number().nonnegative().max(999_999_999.99).optional();

function idsFilterSchema(source: string) {
  return z.array(z.uuid()).min(1).max(50).optional().describe(`IDs from ${source}.`);
}

// Inputs are strict: a filter that was silently ignored would return a wrong answer.
export const McpPeriodInputSchema = z
  .object({ period: optionalPeriodSchema("Competence month") })
  .strict();

export const McpDuePeriodInputSchema = z
  .object({ period: optionalPeriodSchema("Month in which the payments fall due") })
  .strict();

export const McpEmptyInputSchema = z.object({}).strict();

export const McpSearchTransactionsInputSchema = z
  .object({
    period: optionalPeriodSchema("Competence month"),
    dateStart: DateInputSchema.optional().describe(
      "First purchase date, YYYY-MM-DD. Send it with dateEnd; together they replace period and bring every installment of a purchase, each with its own period.",
    ),
    dateEnd: DateInputSchema.optional().describe("Last purchase date, YYYY-MM-DD, inclusive."),
    text: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .optional()
      .describe(
        "Text to find in the name, note, person, category, account, card or payment method. Notes are searched but never returned.",
      ),
    type: z.enum(transactionTypes).optional(),
    paymentMethod: z.enum(paymentMethods).optional(),
    settlement: z
      .enum(["paid", "unpaid", "invoice"])
      .optional()
      .describe(
        "paid, unpaid, or invoice for card purchases, which stay under invoice even after it is paid.",
      ),
    categoryIds: idsFilterSchema("list_reference_data; a parent includes its subcategories"),
    personIds: idsFilterSchema("list_reference_data"),
    tagIds: idsFilterSchema("list_reference_data"),
    accountIds: idsFilterSchema("list_accounts_and_cards"),
    cardIds: idsFilterSchema("list_accounts_and_cards"),
    minAmount: amountFilterSchema.describe("Compared with the unsigned amount of each item."),
    maxAmount: amountFilterSchema.describe("Compared with the unsigned amount of each item."),
    sort: z
      .enum(transactionSorts)
      .optional()
      .describe("amount and amountAsc order by the unsigned purchaseAmount, not by the share."),
    page: z.number().int().min(1).default(1),
    pageSize: z.literal([10, 20, 50]).default(20),
  })
  .strict()
  .refine((input) => Boolean(input.dateStart) === Boolean(input.dateEnd), {
    message: "Send dateStart and dateEnd together",
    path: ["dateEnd"],
  });

export const McpCompareCategorySpendingInputSchema = z
  .object({
    startPeriod: PeriodInputSchema.describe("First competence month, YYYY-MM."),
    endPeriod: PeriodInputSchema.describe(
      "Last competence month, YYYY-MM. At most 24 months in total.",
    ),
    categoryIds: idsFilterSchema("list_reference_data; omit for every category"),
  })
  .strict();

// Outputs pick fields from the API contracts. Parsing with them drops everything else, such as
// notes, emails, logos and avatars, which would leave for the model provider without being needed.
const categoryTotalSchema = DashboardCategoryBreakdownOutputSchema.shape.expenses.element.pick({
  categoryId: true,
  categoryName: true,
  amount: true,
  previousAmount: true,
  count: true,
  percentage: true,
});

export const McpMonthOverviewOutputSchema = z.object({
  metrics: DashboardMetricsOutputSchema,
  totalAccountBalance: DashboardAccountsOutputSchema.shape.totalBalance,
  paymentStatus: DashboardPaymentStatusOutputSchema.omit({ period: true }),
  incomeByCategory: z.array(categoryTotalSchema),
  expensesByCategory: z.array(categoryTotalSchema),
  expenseCreditsByCategory: DashboardCategoryBreakdownOutputSchema.shape.expenseCredits.describe(
    "Categories whose refunds exceeded their expenses. Subtract them from expensesByCategory to reach the expenses of the month.",
  ),
});

export const McpSearchTransactionsOutputSchema = PaginatedTransactionsOutputSchema.extend({
  items: z.array(
    TransactionOutputSchema.pick({
      id: true,
      type: true,
      origin: true,
      name: true,
      amount: true,
      purchaseDate: true,
      period: true,
      dueDate: true,
      isSettled: true,
      paymentMethod: true,
      condition: true,
      currentInstallment: true,
      installmentCount: true,
      recurrenceFrequency: true,
      categoryId: true,
      categoryName: true,
      personId: true,
      personName: true,
      accountId: true,
      accountName: true,
      cardId: true,
      cardName: true,
      sourceAccountName: true,
      destinationAccountName: true,
      tagIds: true,
      isDivided: true,
      refundedAmount: true,
    }).extend({
      isSettled: TransactionOutputSchema.shape.isSettled.describe(
        "null on card purchases, which are paid through their invoice: see its status in get_payments_due.",
      ),
      purchaseAmount: TransactionOutputSchema.shape.amount.describe(
        "Whole purchase. On a divided purchase, amount, personId and personName are this person's share.",
      ),
    }),
  ),
  total: PaginatedTransactionsOutputSchema.shape.total.describe(
    "Entries found in all pages. A divided purchase counts once, but lists one item per person.",
  ),
});

export const McpAccountsAndCardsOutputSchema = z.object({
  period: periodSchema,
  accounts: z.array(
    AccountOutputSchema.pick({
      id: true,
      name: true,
      type: true,
      excludeFromBalance: true,
      isArchived: true,
    }).extend({ summary: AccountPeriodSummarySchema.omit({ period: true }) }),
  ),
  cards: z.array(
    CardOutputSchema.pick({
      id: true,
      accountId: true,
      name: true,
      brand: true,
      status: true,
    }).extend({
      invoice: CardInvoiceSummarySchema.pick({
        period: true,
        amount: true,
        carriedCredit: true,
        paidAmount: true,
        remainingAmount: true,
        status: true,
        closingDate: true,
        dueDate: true,
        totalLimit: true,
        usedLimit: true,
        availableLimit: true,
        usagePercentage: true,
      }),
    }),
  ),
});

export const McpPaymentsDueOutputSchema = z.object({
  period: periodSchema,
  bills: DashboardBillsOutputSchema.pick({ totalOpen: true, overdueCount: true }).extend({
    items: z.array(
      DashboardBillSchema.pick({
        name: true,
        amount: true,
        dueDate: true,
        settledDate: true,
        isSettled: true,
        status: true,
        paymentMethod: true,
        condition: true,
        currentInstallment: true,
        installmentCount: true,
        accountName: true,
        categoryName: true,
      }),
    ),
  }),
  invoices: DashboardInvoicesOutputSchema.pick({ totalRemaining: true }).extend({
    items: z.array(
      DashboardInvoiceSchema.pick({
        cardId: true,
        cardName: true,
        amount: true,
        carriedCredit: true,
        paidAmount: true,
        remainingAmount: true,
        status: true,
        closingDate: true,
        dueDate: true,
      }),
    ),
  }),
});

export const McpBudgetsAndGoalsOutputSchema = z.object({
  budgets: BudgetOverviewOutputSchema.omit({ unbudgetedItems: true }).extend({
    items: z.array(
      BudgetOutputSchema.pick({
        categoryId: true,
        categoryName: true,
        amount: true,
        actualSpentAmount: true,
        projectedAmount: true,
        committedAmount: true,
        remainingAmount: true,
        exceededAmount: true,
        usagePercentage: true,
        status: true,
      }),
    ),
  }),
  goals: z.array(
    GoalOutputSchema.pick({
      id: true,
      name: true,
      targetAmount: true,
      currentAmount: true,
      remainingAmount: true,
      progressPercentage: true,
      targetDate: true,
      status: true,
      paceStatus: true,
      requiredMonthlyAmount: true,
    }),
  ),
});

const categoryComparisonSchema = CategoryTrendCategoryOutputSchema.pick({
  categoryId: true,
  name: true,
  type: true,
  totalAmount: true,
  averageAmount: true,
}).extend({
  values: z.array(
    CategoryTrendValueOutputSchema.pick({
      period: true,
      totalAmount: true,
      changeAmount: true,
      changePercentage: true,
    }),
  ),
});

export const McpCompareCategorySpendingOutputSchema = z.object({
  // The omitted totals add income to expenses, which reads as spending.
  summary: CategoryTrendsSummaryOutputSchema.omit({
    actualAmount: true,
    recurringAmount: true,
    totalAmount: true,
  }),
  categories: z.array(
    categoryComparisonSchema.extend({
      subcategories: z
        .array(categoryComparisonSchema)
        .optional()
        .describe("Already included in the amounts of the category: do not add them again."),
    }),
  ),
});

export const McpReferenceDataOutputSchema = z.object({
  categories: z.array(
    CategoryOutputSchema.pick({
      id: true,
      name: true,
      type: true,
      parentId: true,
      parentName: true,
    }),
  ),
  people: z.array(PersonOutputSchema.pick({ id: true, name: true, role: true, status: true })),
  tags: z.array(TagOutputSchema.pick({ id: true, name: true, status: true })),
});

export type McpPeriodInput = z.infer<typeof McpPeriodInputSchema>;
export type McpSearchTransactionsInput = z.infer<typeof McpSearchTransactionsInputSchema>;
export type McpCompareCategorySpendingInput = z.infer<typeof McpCompareCategorySpendingInputSchema>;
