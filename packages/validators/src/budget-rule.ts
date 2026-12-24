import { z } from "@hono/zod-openapi";
import {
  budgetBuckets,
  budgetRuleModes,
  budgetRuleStatuses,
  defaultBudgetRuleHistoryMonths,
  isValidBudgetRuleTargets,
} from "@openmonetis/domain/budget-rule";
import {
  transactionConditions,
  transactionOrigins,
  transactionTypes,
} from "@openmonetis/domain/transactions";
import { PeriodInputSchema } from "./date-range";

const periodSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const dateSchema = z.iso.date().regex(/^[1-9]\d{3}-/);

export const BudgetBucketSchema = z.enum(budgetBuckets).openapi("BudgetBucket");

export const budgetBucketFilterValues = [...budgetBuckets, "unclassified"] as const;
export const BudgetBucketFilterSchema = z
  .enum(budgetBucketFilterValues)
  .openapi("BudgetBucketFilter");

export const BudgetRuleTargetsSchema = z
  .object({
    needsPercentage: z.number().int().min(0).max(100).openapi({ example: 50 }),
    wantsPercentage: z.number().int().min(0).max(100).openapi({ example: 30 }),
    savingsPercentage: z.number().int().min(0).max(100).openapi({ example: 20 }),
  })
  .strict()
  .refine(isValidBudgetRuleTargets, {
    message: "Budget rule percentages must sum to 100",
    path: ["savingsPercentage"],
  })
  .openapi("BudgetRuleTargets");

export const UpdateBudgetRuleSettingsInputSchema = BudgetRuleTargetsSchema.openapi(
  "UpdateBudgetRuleSettingsInput",
);

export const BudgetRuleSettingsOutputSchema = z
  .object({
    needsPercentage: z.number().int().min(0).max(100),
    wantsPercentage: z.number().int().min(0).max(100),
    savingsPercentage: z.number().int().min(0).max(100),
  })
  .openapi("BudgetRuleSettings");

export const GetBudgetRuleReportQuerySchema = z
  .object({
    period: PeriodInputSchema.optional().openapi({
      param: { name: "period", in: "query" },
      example: "2026-10",
    }),
    mode: z
      .enum(budgetRuleModes)
      .optional()
      .default("actual")
      .openapi({
        param: { name: "mode", in: "query" },
        example: "actual",
      }),
    historyMonths: z
      .preprocess((value) => {
        if (value === undefined) return undefined;
        if (typeof value === "number") return value;
        if (typeof value === "string") {
          return /^\d+$/.test(value) ? Number(value) : Number.NaN;
        }
        return Number.NaN;
      }, z.number().int().min(1).max(12).optional().default(defaultBudgetRuleHistoryMonths))
      .openapi({
        type: "integer",
        minimum: 1,
        maximum: 12,
        param: { name: "historyMonths", in: "query" },
        example: 6,
      }),
  })
  .openapi("GetBudgetRuleReportQuery");

export const BudgetRuleBucketSummarySchema = z
  .object({
    bucket: BudgetBucketSchema,
    targetPercentage: z.number().int().min(0).max(100),
    targetAmount: z.number(),
    actualAmount: z.number(),
    actualPercentage: z.number().nullable(),
    differenceAmount: z.number(),
    status: z.enum(budgetRuleStatuses),
    transactionCount: z.number().int().nonnegative(),
  })
  .openapi("BudgetRuleBucketSummary");

export const BudgetRuleItemOutputSchema = z
  .object({
    id: z.string(),
    targetKind: z.enum(["transaction", "recurringRule", "pendingDebt"]),
    targetId: z.string().uuid(),
    name: z.string(),
    date: dateSchema,
    type: z.enum(transactionTypes),
    origin: z.enum(transactionOrigins),
    condition: z.enum(transactionConditions),
    amount: z.number(),
    categoryId: z.string().uuid().nullable(),
    categoryName: z.string().nullable(),
    categoryIcon: z.string().nullable(),
    budgetBucket: BudgetBucketSchema.nullable(),
    suggestedBucket: BudgetBucketSchema.nullable(),
    editable: z.boolean(),
  })
  .openapi("BudgetRuleItem");

export const BudgetRuleHistoryPointSchema = z
  .object({
    period: periodSchema,
    incomeAmount: z.number(),
    needsAmount: z.number(),
    wantsAmount: z.number(),
    savingsAmount: z.number(),
    unclassifiedAmount: z.number(),
    needsPercentage: z.number().nullable(),
    wantsPercentage: z.number().nullable(),
    savingsPercentage: z.number().nullable(),
    unclassifiedPercentage: z.number().nullable(),
  })
  .openapi("BudgetRuleHistoryPoint");

export const BudgetRuleReportOutputSchema = z
  .object({
    period: periodSchema,
    mode: z.enum(budgetRuleModes),
    targets: BudgetRuleSettingsOutputSchema,
    incomeAmount: z.number(),
    classifiedAmount: z.number(),
    unclassifiedAmount: z.number(),
    unclassifiedPercentage: z.number().nullable(),
    unclassifiedCount: z.number().int().nonnegative(),
    unallocatedBalanceAmount: z.number(),
    unallocatedBalancePercentage: z.number().nullable(),
    buckets: z.array(BudgetRuleBucketSummarySchema),
    items: z.array(BudgetRuleItemOutputSchema),
    history: z.array(BudgetRuleHistoryPointSchema),
  })
  .openapi("BudgetRuleReport");

export const ClassifyBudgetRuleItemInputSchema = z
  .object({
    targetKind: z.enum(["transaction", "recurringRule"]),
    targetId: z.string().uuid(),
    budgetBucket: BudgetBucketSchema.nullable(),
  })
  .strict()
  .openapi("ClassifyBudgetRuleItemInput");

export const ClassifyBudgetRuleItemOutputSchema = z
  .object({
    targetKind: z.enum(["transaction", "recurringRule"]),
    targetId: z.string().uuid(),
    budgetBucket: BudgetBucketSchema.nullable(),
  })
  .openapi("ClassifyBudgetRuleItemOutput");

export type BudgetBucketFilter = z.infer<typeof BudgetBucketFilterSchema>;
export type UpdateBudgetRuleSettingsInput = z.infer<typeof UpdateBudgetRuleSettingsInputSchema>;
export type BudgetRuleSettingsOutput = z.infer<typeof BudgetRuleSettingsOutputSchema>;
export type GetBudgetRuleReportQuery = z.infer<typeof GetBudgetRuleReportQuerySchema>;
export type BudgetRuleBucketSummaryOutput = z.infer<typeof BudgetRuleBucketSummarySchema>;
export type BudgetRuleItemOutput = z.infer<typeof BudgetRuleItemOutputSchema>;
export type BudgetRuleHistoryPointOutput = z.infer<typeof BudgetRuleHistoryPointSchema>;
export type BudgetRuleReportOutput = z.infer<typeof BudgetRuleReportOutputSchema>;
export type ClassifyBudgetRuleItemInput = z.infer<typeof ClassifyBudgetRuleItemInputSchema>;
export type ClassifyBudgetRuleItemOutput = z.infer<typeof ClassifyBudgetRuleItemOutputSchema>;
