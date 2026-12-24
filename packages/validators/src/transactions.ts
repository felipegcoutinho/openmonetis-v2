import { z } from "@hono/zod-openapi";
import { importRowResolutions, reconciliationStatuses } from "@openmonetis/domain/reconciliation";
import { recurringActions } from "@openmonetis/domain/recurring-transactions";
import {
  importRowTypes,
  importTransferDirections,
  maximumInstallmentCount,
  maximumRecurrenceOccurrenceCount,
  minimumInstallmentCount,
  minimumRecurrenceOccurrenceCount,
  paymentMethods,
  recurrenceFrequencies,
  transactionConditions,
  transactionOrigins,
  transactionTypes,
  transferLegs,
  validateTransactionSplits,
} from "@openmonetis/domain/transactions";
import { BudgetBucketFilterSchema, BudgetBucketSchema } from "./budget-rule";
import { DateInputSchema, PeriodInputSchema } from "./date-range";
import { DueDateAdjustmentDetailsSchema } from "./due-date-rules";
import { TagIdsSchema } from "./tags";

export {
  maximumInstallmentCount,
  maximumRecurrenceOccurrenceCount,
  minimumInstallmentCount,
  minimumRecurrenceOccurrenceCount,
  paymentMethods,
  recurrenceFrequencies,
  transactionConditions,
  transactionTypes,
};

const dateSchema = z.iso.date().regex(/^[1-9]\d{3}-/);
const periodSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const nullableUuidSchema = z.string().uuid().nullable().optional();
const nonBlankCoercedAmountSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
  z.coerce.number().nonnegative().max(999_999_999.99),
);
export const InstallmentOptionsQuerySchema = z
  .object({ amount: z.coerce.number().positive().max(999_999_999.99).multipleOf(0.01) })
  .openapi("InstallmentOptionsQuery");
export const InstallmentOptionOutputSchema = z.object({
  count: z.number().int().min(minimumInstallmentCount).max(maximumInstallmentCount),
  minimumAmount: z.number().nonnegative(),
  maximumAmount: z.number().nonnegative(),
});
export const InstallmentOptionsOutputSchema = z
  .object({
    options: z
      .array(InstallmentOptionOutputSchema)
      .length(maximumInstallmentCount - minimumInstallmentCount + 1),
  })
  .openapi("InstallmentOptionsOutput");
export type InstallmentOptionsQuery = z.infer<typeof InstallmentOptionsQuerySchema>;
export type InstallmentOptionOutput = z.infer<typeof InstallmentOptionOutputSchema>;
export type InstallmentOptionsOutput = z.infer<typeof InstallmentOptionsOutputSchema>;
export const RecurrenceEndDateQuerySchema = z
  .object({
    startDate: DateInputSchema,
    anchorDate: DateInputSchema.optional(),
    dueDate: DateInputSchema.optional(),
    frequency: z.enum(recurrenceFrequencies),
    occurrenceCount: z.coerce
      .number()
      .int()
      .min(minimumRecurrenceOccurrenceCount)
      .max(maximumRecurrenceOccurrenceCount),
  })
  .openapi("RecurrenceEndDateQuery");
export const RecurrenceEndDateOutputSchema = z
  .object({
    endDate: dateSchema.nullable().openapi({
      description:
        "Inclusive recurrenceEndDate that keeps exactly occurrenceCount occurrences from startDate; null when no date can keep that count",
    }),
  })
  .openapi("RecurrenceEndDateOutput");
export type RecurrenceEndDateQuery = z.infer<typeof RecurrenceEndDateQuerySchema>;
export type RecurrenceEndDateOutput = z.infer<typeof RecurrenceEndDateOutputSchema>;

const csvUuidSchema = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value) return [];

    const values = value.split(",").filter(Boolean);
    for (const item of values) {
      if (!z.uuid().safeParse(item).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Expected a comma-separated UUID list",
        });
        return z.NEVER;
      }
    }
    return [...new Set(values)];
  });

const TransactionNameSchema = z.string().trim().min(1).max(160);

const TransactionFieldsSchema = z.object({
  tagIds: TagIdsSchema.optional(),
  budgetBucket: BudgetBucketSchema.nullable().optional().openapi({ example: "needs" }),
  type: z.enum(transactionTypes).openapi({ example: "expense" }),
  condition: z.enum(transactionConditions).default("single").openapi({ example: "single" }),
  paymentMethod: z.enum(paymentMethods).openapi({ example: "pix" }),
  name: TransactionNameSchema.openapi({ example: "Aluguel" }),
  amount: z.number().positive().multipleOf(0.01).max(999_999_999.99).openapi({ example: 2500 }),
  purchaseDate: DateInputSchema.openapi({ example: "2026-07-07" }),
  invoicePeriod: PeriodInputSchema.nullable().optional().openapi({ example: "2026-08" }),
  personId: z.string().uuid().openapi({ example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de" }),
  accountId: nullableUuidSchema.openapi({ example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de" }),
  cardId: nullableUuidSchema.openapi({ example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de" }),
  categoryId: nullableUuidSchema.openapi({
    example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
  }),
  sourceAccountId: nullableUuidSchema.openapi({
    example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
  }),
  destinationAccountId: nullableUuidSchema.openapi({
    example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
  }),
  dueDateRuleExcluded: z.boolean().optional(),
  dueDate: DateInputSchema.nullable().optional().openapi({ example: "2026-07-10" }),
  settledDate: DateInputSchema.nullable().optional(),
  boletoPaymentDate: DateInputSchema.nullable().optional().openapi({ example: "2026-07-09" }),
  installmentCount: z
    .number()
    .int()
    .min(minimumInstallmentCount)
    .max(maximumInstallmentCount)
    .nullable()
    .optional()
    .openapi({ example: 12 }),
  recurrenceFrequency: z
    .enum(recurrenceFrequencies)
    .nullable()
    .optional()
    .openapi({ example: "monthly" }),
  recurrenceEndDate: DateInputSchema.nullable().optional().openapi({
    example: "2027-12-31",
    description:
      "Inclusive optional last occurrence date. Null means no deadline; version boundaries are managed independently.",
  }),
  isSettled: z.boolean().nullable().optional().openapi({ example: true }),
  note: z.string().trim().max(1000).nullable().optional().openapi({
    example: "Contrato residencial",
  }),
  splitShares: z
    .array(
      z.object({
        personId: z.string().uuid(),
        amount: z.number().positive().multipleOf(0.01).max(999_999_999.99),
      }),
    )
    .min(2)
    .max(50)
    .nullable()
    .optional(),
});

const CreateTransactionFieldsSchema = TransactionFieldsSchema.extend({
  startInstallment: z.number().int().min(1).max(60).optional().openapi({ example: 5 }),
});

export const TransactionInputSchema = CreateTransactionFieldsSchema.superRefine((data, ctx) => {
  if (data.type === "income" && data.budgetBucket) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["budgetBucket"],
      message: "Income transactions cannot be assigned to a 50/30/20 bucket",
    });
  }

  if (data.splitShares) {
    if (data.type === "transfer") {
      ctx.addIssue({
        code: "custom",
        path: ["splitShares"],
        message: "Transfers cannot be split between people",
      });
    } else if (!validateTransactionSplits(data.amount, data.splitShares)) {
      ctx.addIssue({
        code: "custom",
        path: ["splitShares"],
        message: "Split people must be unique and sum to the total",
      });
    }
  }

  if (data.condition === "installment" && !data.installmentCount) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["installmentCount"],
      message: "Installment transactions require installmentCount",
    });
  }

  if (data.condition !== "installment" && data.installmentCount) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["installmentCount"],
      message: "installmentCount is only allowed for installment transactions",
    });
  }

  if (
    data.condition === "installment" &&
    data.startInstallment !== undefined &&
    data.installmentCount !== null &&
    data.installmentCount !== undefined &&
    data.startInstallment > data.installmentCount
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["startInstallment"],
      message: "startInstallment cannot exceed installmentCount",
    });
  }

  if (data.condition !== "installment" && data.startInstallment !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["startInstallment"],
      message: "startInstallment is only allowed for installment transactions",
    });
  }

  if (data.condition === "recurring" && !data.recurrenceFrequency) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["recurrenceFrequency"],
      message: "Recurring transactions require recurrenceFrequency",
    });
  }

  if (data.condition !== "recurring" && data.recurrenceFrequency) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["recurrenceFrequency"],
      message: "recurrenceFrequency is only allowed for recurring transactions",
    });
  }

  if (
    data.recurrenceEndDate &&
    (data.condition !== "recurring" || data.recurrenceEndDate < data.purchaseDate)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["recurrenceEndDate"],
      message:
        "Recurring end date must be on or after purchaseDate and only applies to recurring transactions",
    });
  }

  if (
    data.invoicePeriod &&
    (data.paymentMethod !== "credit_card" || data.condition === "recurring")
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["invoicePeriod"],
      message: "invoicePeriod is only allowed for non-recurring credit card transactions",
    });
  }

  if (
    (data.paymentMethod !== "boleto" || data.condition === "recurring") &&
    data.boletoPaymentDate
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["boletoPaymentDate"],
      message: "boletoPaymentDate is only allowed for non-recurring boleto transactions",
    });
  }

  if (
    data.paymentMethod === "boleto" &&
    data.condition !== "recurring" &&
    data.isSettled === true &&
    !data.boletoPaymentDate
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["boletoPaymentDate"],
      message: "Settled boleto transactions require boletoPaymentDate",
    });
  }

  if (
    data.paymentMethod === "boleto" &&
    data.condition !== "recurring" &&
    data.isSettled !== true &&
    data.boletoPaymentDate
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["boletoPaymentDate"],
      message: "boletoPaymentDate requires a settled boleto transaction",
    });
  }

  if (data.type === "transfer") {
    if (data.condition === "installment") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["condition"],
        message: "Transfers must use the single or recurring condition",
      });
    }

    if (data.paymentMethod !== "bank_transfer") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentMethod"],
        message: "Transfers must use the bank transfer payment method",
      });
    }

    if (!data.sourceAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "Transfers require sourceAccountId",
      });
    }

    if (!data.destinationAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationAccountId"],
        message: "Transfers require destinationAccountId",
      });
    }

    if (data.sourceAccountId && data.destinationAccountId === data.sourceAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationAccountId"],
        message: "Transfer accounts must be different",
      });
    }

    return;
  }

  if (!data.categoryId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["categoryId"],
      message: "Income and expense transactions require categoryId",
    });
  }

  if (data.paymentMethod === "credit_card") {
    if (!data.cardId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cardId"],
        message: "Credit card transactions require cardId",
      });
    }

    return;
  }

  if (!data.accountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["accountId"],
      message: "Non-credit transactions require accountId",
    });
  }
}).openapi("CreateTransaction");

const UpdateTransactionFieldsSchema = TransactionFieldsSchema.omit({ condition: true })
  .partial()
  .extend({ condition: z.enum(transactionConditions).optional() })
  .strict();

export const UpdateTransactionInputSchema = UpdateTransactionFieldsSchema.superRefine(
  (data, ctx) => {
    if (!Object.values(data).some((value) => value !== undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "Provide at least one field to update",
      });
    }
    if (data.type === "income" && data.budgetBucket) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["budgetBucket"],
        message: "Income transactions cannot be assigned to a 50/30/20 bucket",
      });
    }

    if (data.splitShares) {
      if (data.type === "transfer") {
        ctx.addIssue({
          code: "custom",
          path: ["splitShares"],
          message: "Transfers cannot be split between people",
        });
      } else if (
        new Set(data.splitShares.map((share) => share.personId)).size !== data.splitShares.length
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["splitShares"],
          message: "Split people must be unique",
        });
      } else if (
        data.amount !== undefined &&
        !validateTransactionSplits(data.amount, data.splitShares)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["splitShares"],
          message: "Split people must be unique and sum to the total",
        });
      }
    }
  },
).openapi("UpdateTransaction");

export const TransactionParamsSchema = z
  .object({
    id: z
      .string()
      .uuid()
      .openapi({
        param: {
          name: "id",
          in: "path",
        },
        example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
      }),
  })
  .openapi("TransactionParams");

export const CreateTransactionRefundInputSchema = z
  .object({
    amount: z.number().positive().multipleOf(0.01).max(999_999_999.99),
    receivedAt: DateInputSchema,
    invoicePeriod: PeriodInputSchema.nullable().optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .openapi("CreateTransactionRefundInput");

export const TransactionRefundOutputSchema = z
  .object({
    id: z.uuid(),
    sourceTransactionId: z.uuid(),
    amount: z.number().positive(),
    remainingRefundableAmount: z.number().nonnegative(),
  })
  .openapi("TransactionRefund");

export const transactionSorts = [
  "recent",
  "oldest",
  "dueDate",
  "amount",
  "amountAsc",
  "name",
  "nameDesc",
] as const;

export const transactionTimings = ["current", "upcoming"] as const;

export const ListTransactionsQuerySchema = z
  .object({
    period: PeriodInputSchema.optional().openapi({
      param: {
        name: "period",
        in: "query",
      },
      example: "2026-07",
    }),
    q: z.string().trim().min(1).max(160).optional(),
    type: z.enum(transactionTypes).optional(),
    condition: z.enum(transactionConditions).optional(),
    paymentMethod: z.enum(paymentMethods).optional(),
    settlement: z.enum(["paid", "unpaid", "invoice"]).optional(),
    view: z.literal("accountStatement").optional(),
    payables: z
      .literal("true")
      .transform(() => true as const)
      .optional(),
    sort: z.enum(transactionSorts).optional(),
    timing: z.enum(transactionTimings).optional().openapi({
      description:
        "upcoming keeps only unsettled entries dated after today; current keeps all the others. Omit for both.",
    }),
    personIds: csvUuidSchema,
    categoryIds: csvUuidSchema,
    tagIds: csvUuidSchema.optional(),
    budgetBucket: BudgetBucketFilterSchema.optional(),
    withoutTags: z
      .literal("true")
      .transform(() => true as const)
      .optional(),
    accountIds: csvUuidSchema,
    cardIds: csvUuidSchema,
    minAmount: nonBlankCoercedAmountSchema.optional(),
    maxAmount: nonBlankCoercedAmountSchema.optional(),
    dateStart: DateInputSchema.optional(),
    dateEnd: DateInputSchema.optional(),
    hasAttachments: z
      .enum(["true"])
      .optional()
      .transform((value) => value === "true"),
    isDivided: z
      .enum(["true"])
      .optional()
      .transform((value) => value === "true"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((value) => [5, 10, 20, 30, 40, 50, 100].includes(value))
      .default(30),
  })
  .superRefine((data, ctx) => {
    if (data.withoutTags && data.tagIds?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tagIds"],
        message: "withoutTags cannot be combined with tagIds",
      });
    }
    if (data.view === "accountStatement" && data.accountIds.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accountIds"],
        message: "An account statement requires exactly one account",
      });
    }
    if (
      data.minAmount !== undefined &&
      data.maxAmount !== undefined &&
      data.minAmount > data.maxAmount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxAmount"],
        message: "maxAmount must be greater than minAmount",
      });
    }
    if (data.dateStart && data.dateEnd && data.dateStart > data.dateEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateEnd"],
        message: "dateEnd must not be before dateStart",
      });
    }
  })
  .openapi("ListTransactionsQuery");

export const ExportTransactionsQuerySchema = ListTransactionsQuerySchema.safeExtend({
  format: z.enum(["csv", "xlsx"]),
}).openapi("ExportTransactionsQuery");

export const TransactionExportOutputSchema = z
  .object({
    fileName: z.string(),
    contentType: z.enum([
      "text/csv;charset=utf-8",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ]),
    contentBase64: z.string(),
    rowCount: z.number().int().nonnegative(),
  })
  .openapi("TransactionExport");

export type ExportTransactionsQuery = z.infer<typeof ExportTransactionsQuerySchema>;
export type TransactionExportOutput = z.infer<typeof TransactionExportOutputSchema>;
export const transactionActionScopes = ["single", "future", "series"] as const;
export const TransactionActionScopeSchema = z.enum(transactionActionScopes);
export const TransactionActionInputSchema = z.object({
  scope: TransactionActionScopeSchema.default("single"),
});
export const TransactionActionQuerySchema =
  TransactionActionInputSchema.openapi("TransactionActionQuery");
export const RecurringRuleOccurrenceQuerySchema = z
  .object({ occurrenceDate: DateInputSchema })
  .openapi("RecurringRuleOccurrenceQuery");
export const UpdateRecurringRuleQuerySchema = z
  .object({
    scope: TransactionActionScopeSchema.default("series"),
    occurrenceDate: DateInputSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scope !== "series" && !data.occurrenceDate) {
      ctx.addIssue({
        code: "custom",
        path: ["occurrenceDate"],
        message: "Scoped recurring edits require occurrenceDate",
      });
    }
  })
  .openapi("UpdateRecurringRuleQuery");
export const BulkTransactionsInputSchema = z.object({ ids: z.array(z.uuid()).min(1).max(500) });
export const BulkCategorizeTransactionsInputSchema = BulkTransactionsInputSchema.extend({
  categoryId: z.uuid(),
})
  .strict()
  .openapi("BulkCategorizeTransactionsInput");
export type BulkCategorizeTransactionsInput = z.infer<typeof BulkCategorizeTransactionsInputSchema>;
export const bulkTagOperations = ["add", "remove"] as const;
export const BulkTagTransactionsInputSchema = BulkTransactionsInputSchema.extend({
  operation: z.enum(bulkTagOperations),
  tagIds: TagIdsSchema.min(1),
})
  .strict()
  .openapi("BulkTagTransactionsInput");
export type BulkTagTransactionsInput = z.infer<typeof BulkTagTransactionsInputSchema>;
export const BulkBudgetBucketTransactionsInputSchema = BulkTransactionsInputSchema.extend({
  budgetBucket: BudgetBucketSchema.nullable(),
})
  .strict()
  .openapi("BulkBudgetBucketTransactionsInput");
export type BulkBudgetBucketTransactionsInput = z.infer<
  typeof BulkBudgetBucketTransactionsInputSchema
>;
export const BulkRenameTransactionsInputSchema = z
  .object({
    items: z
      .array(z.object({ id: z.uuid(), name: TransactionNameSchema }).strict())
      .min(1)
      .max(500)
      .refine(
        (items) => new Set(items.map((item) => item.id)).size === items.length,
        "Duplicate transactions are not allowed",
      ),
  })
  .strict()
  .openapi("BulkRenameTransactionsInput");
export type BulkRenameTransactionsInput = z.infer<typeof BulkRenameTransactionsInputSchema>;
export const BulkDeleteTransactionsInputSchema = BulkTransactionsInputSchema.strict().openapi(
  "BulkDeleteTransactionsInput",
);
export type BulkDeleteTransactionsInput = z.infer<typeof BulkDeleteTransactionsInputSchema>;
export const BulkTransactionsOutputSchema = z
  .object({ ids: z.array(z.uuid()) })
  .openapi("BulkTransactionsOutput");
export type BulkTransactionsOutput = z.infer<typeof BulkTransactionsOutputSchema>;
export const LateChargeInputSchema = z
  .object({
    amount: z.number().positive().max(999_999_999.99).multipleOf(0.01),
    categoryId: z.uuid(),
  })
  .strict()
  .openapi("LateChargeInput", {
    description:
      "Interest and fines paid together with a bill, recorded as their own expense in the chosen category",
  });
export type LateChargeInput = z.infer<typeof LateChargeInputSchema>;
export const SettleTransactionsInputSchema = BulkTransactionsInputSchema.extend({
  isSettled: z.boolean(),
  settledDate: DateInputSchema.optional(),
  settledAmount: z.number().positive().max(999_999_999.99).multipleOf(0.01).optional(),
  accountId: z.uuid().optional(),
  lateCharge: LateChargeInputSchema.optional(),
});
export const RecurringRuleActionInputSchema = z.object({
  status: z.enum(["active", "paused", "cancelled"]),
  occurrenceDate: DateInputSchema.optional(),
});
export const RecurringOccurrenceActionInputSchema = z
  .object({
    action: z.enum(recurringActions),
    occurrenceDate: DateInputSchema,
  })
  .strict()
  .openapi("RecurringOccurrenceActionInput");
export type RecurringOccurrenceActionInput = z.infer<typeof RecurringOccurrenceActionInputSchema>;
export const SettleRecurringOccurrenceInputSchema = z.object({
  recurringRuleId: z.string().uuid(),
  purchaseDate: DateInputSchema,
  isSettled: z.boolean(),
  settledDate: DateInputSchema.optional(),
  settledAmount: z.number().positive().max(999_999_999.99).multipleOf(0.01).optional(),
  accountId: z.uuid().optional(),
  lateCharge: LateChargeInputSchema.optional(),
});

export const PreviewTransactionImportInputSchema = z
  .object({
    fileName: z.string().trim().min(1).max(255),
    contentBase64: z
      .string()
      .min(1)
      .max(7_100_000)
      .regex(/^[A-Za-z0-9+/]+=*$/),
  })
  .openapi("PreviewTransactionImportInput");

export const ImportedTransactionRowSchema = z.object({
  externalId: z.string().max(255).nullable(),
  purchaseDate: DateInputSchema,
  amount: z.number().positive().multipleOf(0.01).max(999_999_999.99),
  name: z.string().trim().min(1).max(160),
  type: z.enum(["income", "expense"]),
  categoryName: z.string().trim().max(120).nullable(),
});

export const TransactionImportPreviewOutputSchema = z
  .object({
    sourceName: z.string(),
    sourceFingerprint: z.string().length(64),
    accountNumber: z.string().nullable(),
    period: z.object({ from: dateSchema, to: dateSchema }).nullable(),
    isCreditCard: z.boolean(),
    transactions: z.array(
      ImportedTransactionRowSchema.extend({
        isDuplicate: z.boolean(),
        suggestedCategoryId: z.string().uuid().nullable(),
      }),
    ),
  })
  .openapi("TransactionImportPreview");

export const ImportTransactionsInputSchema = z
  .object({
    sourceFingerprint: z
      .string()
      .length(64)
      .regex(/^[a-f0-9]+$/),
    destinationType: z.enum(["account", "card"]),
    destinationId: z.string().uuid(),
    paymentMethod: z.enum(paymentMethods),
    invoicePeriod: PeriodInputSchema.nullable().optional(),
    rows: z
      .array(
        ImportedTransactionRowSchema.pick({
          externalId: true,
          purchaseDate: true,
          amount: true,
          name: true,
          type: true,
        }).extend({
          resolution: z.enum(importRowResolutions).default("create").openapi({
            description:
              "create imports the row as a new transaction; reconcile links it to reconcileTransactionId",
          }),
          reconcileTransactionId: z.string().uuid().optional(),
          personId: z.string().uuid().optional(),
          categoryId: z.string().uuid().optional(),
          paymentMethod: z.enum(paymentMethods).optional().openapi({
            description:
              "Payment method of this row; when omitted the row uses the batch paymentMethod",
          }),
          type: z.enum(importRowTypes).openapi({
            description:
              "income or expense, or transfer to move money between the destination account and transferAccountId",
          }),
          transferDirection: z.enum(importTransferDirections).optional().openapi({
            description:
              "For transfers: outgoing leaves the destination account, incoming enters it",
          }),
          transferAccountId: z.string().uuid().optional().openapi({
            description: "For transfers: the user's other account, on the opposite side",
          }),
        }),
      )
      .min(1)
      .max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.destinationType === "card" && data.paymentMethod !== "credit_card") {
      ctx.addIssue({
        code: "custom",
        path: ["paymentMethod"],
        message: "Cards require credit_card",
      });
    }
    if (data.destinationType === "account" && data.paymentMethod === "credit_card") {
      ctx.addIssue({
        code: "custom",
        path: ["paymentMethod"],
        message: "Accounts cannot use credit_card",
      });
    }
    const reconciledIds = new Set<string>();
    for (const [index, row] of data.rows.entries()) {
      if (row.type === "transfer") {
        // A transfer moves money between two of the user's own accounts.
        if (data.destinationType !== "account") {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, "type"],
            message: "Transfers can only be imported into an account",
          });
        }
        if (row.resolution !== "create") {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, "resolution"],
            message: "Transfers are imported as new transactions",
          });
        }
        if (!row.transferDirection || !row.transferAccountId) {
          ctx.addIssue({
            code: "custom",
            path: [
              "rows",
              index,
              row.transferDirection ? "transferAccountId" : "transferDirection",
            ],
            message: "Transfers require transferDirection and transferAccountId",
          });
        }
        if (row.transferAccountId && row.transferAccountId === data.destinationId) {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, "transferAccountId"],
            message: "Transfer accounts must be different",
          });
        }
        if (!row.personId) {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, "personId"],
            message: "Transfers require personId",
          });
        }
        if (row.categoryId || (row.paymentMethod && row.paymentMethod !== "bank_transfer")) {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, row.categoryId ? "categoryId" : "paymentMethod"],
            message: "Transfers use the internal category and bank_transfer",
          });
        }
        continue;
      }
      if (row.transferDirection || row.transferAccountId) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "transferAccountId"],
          message: "transferDirection and transferAccountId are only allowed for transfers",
        });
      }
      if (row.resolution === "create" && (!row.personId || !row.categoryId)) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, row.personId ? "categoryId" : "personId"],
          message: "New transactions require personId and categoryId",
        });
      }
      if (row.resolution === "reconcile" && !row.reconcileTransactionId) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "reconcileTransactionId"],
          message: "Reconciled rows require reconcileTransactionId",
        });
      }
      if (row.resolution === "create" && row.reconcileTransactionId) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "reconcileTransactionId"],
          message: "reconcileTransactionId is only allowed for reconciled rows",
        });
      }
      if (row.reconcileTransactionId) {
        if (reconciledIds.has(row.reconcileTransactionId)) {
          ctx.addIssue({
            code: "custom",
            path: ["rows", index, "reconcileTransactionId"],
            message: "A transaction can reconcile a single row",
          });
        }
        reconciledIds.add(row.reconcileTransactionId);
      }
      if (!row.paymentMethod) continue;
      if (data.destinationType === "card" && row.paymentMethod !== "credit_card") {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "paymentMethod"],
          message: "Cards require credit_card",
        });
      }
      if (data.destinationType === "account" && row.paymentMethod === "credit_card") {
        ctx.addIssue({
          code: "custom",
          path: ["rows", index, "paymentMethod"],
          message: "Accounts cannot use credit_card",
        });
      }
    }
    if (data.destinationType === "card" && !data.invoicePeriod) {
      ctx.addIssue({
        code: "custom",
        path: ["invoicePeriod"],
        message: "Cards require invoicePeriod",
      });
    }
    if (data.destinationType === "account" && data.invoicePeriod) {
      ctx.addIssue({
        code: "custom",
        path: ["invoicePeriod"],
        message: "Accounts cannot use invoicePeriod",
      });
    }
  })
  .openapi("ImportTransactionsInput");

export const TransactionImportResultSchema = z
  .object({
    batchId: z.string().uuid(),
    imported: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    reconciled: z.number().int().nonnegative().openapi({
      description: "Rows linked to existing transactions instead of creating new ones",
    }),
    settled: z.number().int().nonnegative().openapi({
      description: "Reconciled pending transactions settled with the statement amount and date",
    }),
  })
  .openapi("TransactionImportResult");

export const TransactionImportUndoResultSchema = z
  .object({
    batchId: z.string().uuid(),
    deleted: z.number().int().nonnegative(),
    unlinked: z.number().int().nonnegative().openapi({
      description: "Reconciled transactions kept and released from the batch",
    }),
  })
  .openapi("TransactionImportUndoResult");

export const TransactionImportMatchesInputSchema = z
  .object({
    destinationType: z.enum(["account", "card"]),
    destinationId: z.string().uuid(),
    rows: z
      .array(
        ImportedTransactionRowSchema.pick({
          purchaseDate: true,
          amount: true,
          name: true,
          type: true,
        }).extend({ rowKey: z.string().min(1).max(64) }),
      )
      .min(1)
      .max(1000),
  })
  .openapi("TransactionImportMatchesInput");

export const TransactionImportMatchCandidateSchema = z.object({
  transactionId: z.string().uuid(),
  name: z.string(),
  amount: z.number().nonnegative().openapi({ description: "Expected amount, unsigned" }),
  purchaseDate: dateSchema,
  isSettled: z.boolean(),
  settledAmount: z.number().nonnegative().nullable(),
  settledDate: dateSchema.nullable(),
  referenceDate: dateSchema,
  dayDistance: z.number().int().nonnegative(),
});

export const TransactionImportMatchesOutputSchema = z
  .object({
    rows: z.array(
      z.object({
        rowKey: z.string(),
        status: z.enum(reconciliationStatuses),
        suggestedTransactionId: z.string().uuid().nullable().openapi({
          description: "Candidate reserved for this row; never reserved for another row",
        }),
        candidates: z.array(TransactionImportMatchCandidateSchema),
      }),
    ),
  })
  .openapi("TransactionImportMatches");

export const TransactionImportBatchParamsSchema = z.object({
  batchId: z
    .string()
    .uuid()
    .openapi({ param: { name: "batchId", in: "path" } }),
});

export const TransactionOutputSchema = z
  .object({
    id: z.string().openapi({ example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de" }),
    recordId: z.string().uuid().nullable().openapi({
      example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
    }),
    recurringRuleId: z.string().uuid().nullable().openapi({
      example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de",
    }),
    seriesId: z.string().uuid().nullable(),
    anticipationId: z.string().uuid().nullable(),
    isRecurring: z.boolean().openapi({ example: false }),
    type: z.enum(transactionTypes).openapi({ example: "expense" }),
    origin: z.enum(transactionOrigins),
    condition: z.enum(transactionConditions).openapi({ example: "single" }),
    paymentMethod: z.enum(paymentMethods).nullable().openapi({ example: "pix" }),
    name: z.string().openapi({ example: "Aluguel" }),
    amount: z.number().openapi({ example: -2500 }),
    displayAmount: z.number().openapi({ example: 2500 }),
    plannedAmount: z.number().nonnegative().optional(),
    settledAmount: z.number().nonnegative().nullable().optional(),
    settledDate: dateSchema.nullable().optional(),
    allocation: z
      .object({
        personId: z.string().uuid(),
        personName: z.string(),
        personAvatarUrl: z.string().nullable(),
        amount: z.number(),
        plannedAmount: z.number().nonnegative().optional(),
      })
      .nullable(),
    purchaseDate: dateSchema.openapi({ example: "2026-07-07" }),
    postingDate: dateSchema.nullable(),
    period: periodSchema.openapi({ example: "2026-07" }),
    personId: z.string().uuid().openapi({ example: "3f6d2b84-6ed0-4a50-b257-8adf0b6178de" }),
    personName: z.string().openapi({ example: "Maria" }),
    personAvatarUrl: z.string().nullable(),
    accountId: z.string().uuid().nullable(),
    accountName: z.string().nullable(),
    accountLogo: z.string().nullable(),
    cardId: z.string().uuid().nullable(),
    cardName: z.string().nullable(),
    cardLogo: z.string().nullable(),
    invoicePaymentCardName: z.string().nullable(),
    invoicePaymentCardLogo: z.string().nullable(),
    categoryId: z.string().uuid().nullable(),
    tagIds: TagIdsSchema.optional(),
    budgetBucket: BudgetBucketSchema.nullable().optional(),
    categoryName: z.string().nullable(),
    categoryIcon: z.string().nullable(),
    sourceAccountId: z.string().uuid().nullable(),
    sourceAccountName: z.string().nullable(),
    sourceAccountLogo: z.string().nullable(),
    destinationAccountId: z.string().uuid().nullable(),
    destinationAccountName: z.string().nullable(),
    destinationAccountLogo: z.string().nullable(),
    transferLeg: z.enum(transferLegs).nullable().openapi({
      description:
        "Which posting of a transfer the entry represents; both means the pair was merged into a single unsigned entry.",
      example: null,
    }),
    dueDate: dateSchema.nullable(),
    originalDueDate: z.iso.date().nullable().optional(),

    dueDateAdjustment: DueDateAdjustmentDetailsSchema.nullable().optional(),
    dueDateExceptionEditable: z.boolean().optional(),
    dueDateRuleExcluded: z.boolean().optional(),
    boletoPaymentDate: dateSchema.nullable(),
    installmentCount: z.number().int().nullable(),
    currentInstallment: z.number().int().nullable(),
    installmentEndPeriod: periodSchema.nullable(),
    recurrenceFrequency: z.enum(recurrenceFrequencies).nullable(),
    recurrenceAnchorDate: dateSchema.nullable().optional(),
    recurrenceEndDate: dateSchema.nullable().optional(),
    isSettled: z.boolean().nullable(),
    note: z.string().nullable(),
    splitShares: z.array(
      z.object({
        personId: z.string().uuid(),
        personName: z.string(),
        personAvatarUrl: z.string().nullable(),
        amount: z.number(),
        plannedAmount: z.number().nonnegative().optional(),
      }),
    ),
    isDivided: z.boolean(),
    refundSourceId: z.string().uuid().nullable(),
    refundedAmount: z.number().nonnegative(),
    refundableAmount: z.number().nonnegative(),
    lateChargeAmount: z.number().nonnegative().openapi({
      description: "Interest and fines paid with this bill, recorded as their own expense",
      example: 0,
    }),
    lateChargeSource: z
      .object({
        transactionId: z.string().uuid().nullable(),
        recurringRuleId: z.string().uuid().nullable(),
        purchaseDate: dateSchema.nullable(),
      })
      .nullable()
      .openapi({
        description:
          "Set on a late charge: the bill it was paid with, a transaction or a recurring occurrence",
      }),
    hasAttachments: z.boolean(),
    createdAt: z.string().nullable().openapi({ example: "2026-07-07T12:00:00.000Z" }),
    updatedAt: z.string().nullable().openapi({ example: "2026-07-07T12:00:00.000Z" }),
  })
  .openapi("Transaction");

export const PaginatedTransactionsOutputSchema = z
  .object({
    items: z.array(TransactionOutputSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
  })
  .openapi("PaginatedTransactions");

export const RecentEstablishmentsOutputSchema = z
  .object({
    items: z.array(z.string().trim().min(1).max(160)).max(100),
  })
  .openapi("RecentEstablishments");

export type TransactionInput = z.infer<typeof TransactionInputSchema>;
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionInputSchema>;
export type TransactionSort = (typeof transactionSorts)[number];
export type TransactionTiming = (typeof transactionTimings)[number];
export type ListTransactionsQuery = z.infer<typeof ListTransactionsQuerySchema>;
export type TransactionOutput = z.infer<typeof TransactionOutputSchema>;
export type PaginatedTransactionsOutput = z.infer<typeof PaginatedTransactionsOutputSchema>;
export type RecentEstablishmentsOutput = z.infer<typeof RecentEstablishmentsOutputSchema>;
export type PreviewTransactionImportInput = z.infer<typeof PreviewTransactionImportInputSchema>;
export type TransactionImportPreview = z.infer<typeof TransactionImportPreviewOutputSchema>;
export type ImportTransactionsInput = z.infer<typeof ImportTransactionsInputSchema>;
export type TransactionImportResult = z.infer<typeof TransactionImportResultSchema>;
export type TransactionImportUndoResult = z.infer<typeof TransactionImportUndoResultSchema>;
export type TransactionImportMatchesInput = z.infer<typeof TransactionImportMatchesInputSchema>;
export type TransactionImportMatchesOutput = z.infer<typeof TransactionImportMatchesOutputSchema>;
export type CreateTransactionRefundInput = z.infer<typeof CreateTransactionRefundInputSchema>;
export type TransactionRefundOutput = z.infer<typeof TransactionRefundOutputSchema>;
export type TransactionActionScope = z.infer<typeof TransactionActionScopeSchema>;
export type UpdateRecurringRuleQuery = z.infer<typeof UpdateRecurringRuleQuerySchema>;
