import { z } from "@hono/zod-openapi";
import {
  cardBrands,
  cardClosingOffsetModes,
  cardClosingRuleTypes,
  cardCycleComparisonTrends,
  cardInvoiceStatuses,
  cardStatuses,
} from "@openmonetis/domain/cards";
import { DateInputSchema, PeriodInputSchema } from "./date-range";
import { DueDateAdjustmentDetailsSchema } from "./due-date-rules";

const AmountSchema = z.number().finite().multipleOf(0.01).positive().max(9999999999.99);
const DayOfMonthSchema = z.number().int().min(1).max(31);
const CalendarPeriodSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

function hasControlCharacter(value: string) {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) as number;
    return codePoint <= 0x1f || codePoint === 0x7f;
  });
}

function isAcceptedLogo(value: string) {
  if (value.startsWith("/logos/")) {
    return (
      value.length > "/logos/".length &&
      !value.includes("..") &&
      !value.includes("\\") &&
      !hasControlCharacter(value)
    );
  }
  const parsedUrl = z.url().safeParse(value);
  if (!parsedUrl.success) return false;
  const protocol = new URL(value).protocol;
  return protocol === "http:" || protocol === "https:";
}

const LogoSchema = z
  .string()
  .trim()
  .max(255)
  .refine(isAcceptedLogo, {
    message: "Use a local /logos/ path or an HTTP(S) URL",
  })
  .nullable()
  .optional();

const CardInputSchema = z.object({
  accountId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  brand: z.enum(cardBrands),
  closingDayPurchasesNextInvoice: z.boolean().optional(),
  status: z.enum(cardStatuses),
  closingRuleType: z.enum(cardClosingRuleTypes),
  closingDay: DayOfMonthSchema.nullable().optional(),
  closingOffsetDays: z.number().int().min(1).max(31).nullable().optional(),
  closingOffsetMode: z.enum(cardClosingOffsetModes).nullable().optional(),
  dueDay: DayOfMonthSchema,
  limit: AmountSchema,
  logo: LogoSchema,
  note: z.string().trim().max(1000).nullable().optional(),
});

export const CreateCardInputSchema = CardInputSchema.extend({
  status: z.enum(cardStatuses).default("active"),
  closingRuleType: z.enum(cardClosingRuleTypes).default("fixedDay"),
})
  .superRefine((input, context) => {
    if (input.closingRuleType === "fixedDay" && input.closingDay == null) {
      context.addIssue({
        code: "custom",
        path: ["closingDay"],
        message: "Informe o dia de fechamento",
      });
    }
    if (
      input.closingRuleType === "daysBeforeDue" &&
      (input.closingOffsetDays == null || input.closingOffsetMode == null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["closingOffsetDays"],
        message: "Informe a quantidade e o tipo de contagem dos dias",
      });
    }
  })
  .openapi("CreateCardInput");

export const ReplaceCardInputSchema = CreateCardInputSchema.openapi("ReplaceCardInput");

export const UpdateCardInputSchema = CardInputSchema.partial()
  .superRefine((input, context) => {
    if (input.closingRuleType === "fixedDay" && input.closingDay == null) {
      context.addIssue({
        code: "custom",
        path: ["closingDay"],
        message: "Informe o dia ao selecionar o fechamento fixo",
      });
    }
    if (
      input.closingRuleType === "daysBeforeDue" &&
      (input.closingOffsetDays == null || input.closingOffsetMode == null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["closingOffsetDays"],
        message: "Informe a quantidade e o tipo de contagem dos dias",
      });
    }
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Provide at least one field to update",
  )
  .openapi("UpdateCardInput");

export const CardParamsSchema = z
  .object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) })
  .openapi("CardParams");

export const CardPeriodQuerySchema = z
  .object({
    period: PeriodInputSchema.optional().openapi({
      param: { name: "period", in: "query" },
      example: "2026-07",
    }),
  })
  .openapi("CardPeriodQuery");

export const CardInvoicePeriodQuerySchema = z
  .object({
    purchaseDate: DateInputSchema.openapi({
      param: { name: "purchaseDate", in: "query" },
      example: "2026-07-21",
    }),
  })
  .openapi("CardInvoicePeriodQuery");

export const CardInvoicePeriodOutputSchema = z
  .object({ period: CalendarPeriodSchema })
  .openapi("CardInvoicePeriodOutput");

export const CardInvoiceSummarySchema = z
  .object({
    period: CalendarPeriodSchema,
    amount: z.number().nonnegative(),
    carriedCredit: z.number().nonnegative(),
    paidAmount: z.number().nonnegative(),
    remainingAmount: z.number().nonnegative(),
    payments: z.array(
      z.object({ id: z.uuid(), amount: z.number().positive(), paidAt: z.iso.date() }),
    ),
    status: z.enum(cardInvoiceStatuses),
    closingDate: z.iso.date(),
    dueDate: z.iso.date(),
    originalDueDate: z.iso.date().nullable().optional(),

    dueDateAdjustment: DueDateAdjustmentDetailsSchema.nullable().optional(),
    dueDateExceptionEditable: z.boolean().optional(),
    dueDateRuleExcluded: z.boolean().optional(),
    totalLimit: z.number().nonnegative(),
    usedLimit: z.number().nonnegative(),
    availableLimit: z.number().nonnegative(),
    usagePercentage: z.number().nonnegative(),
  })
  .openapi("CardInvoiceSummary");

export const CardInvoiceHistoryOutputSchema = z
  .object({
    items: z.array(
      z.object({
        period: CalendarPeriodSchema,
        amount: z.number().nonnegative(),
      }),
    ),
  })
  .openapi("CardInvoiceHistoryOutput");

const CardCycleComparisonSchema = z.object({
  isClosed: z.boolean(),
  dayOfCycle: z.number().int().positive(),
  currentAmount: z.number(),
  previousAmount: z.number(),
  differenceAmount: z.number().nonnegative(),
  trend: z.enum(cardCycleComparisonTrends),
});

const CardCyclePeakDaySchema = z.object({
  date: z.iso.date(),
  amount: z.number(),
});

const CardCycleDailyEntrySchema = z.object({
  date: z.iso.date(),
  amount: z.number(),
  cumulativeAmount: z.number(),
  previousCumulativeAmount: z.number().nullable(),
});

export const CardOutputSchema = z
  .object({
    id: z.uuid(),
    accountId: z.uuid(),
    name: z.string(),
    brand: z.enum(cardBrands),
    closingDayPurchasesNextInvoice: z.boolean(),
    status: z.enum(cardStatuses),
    closingRuleType: z.enum(cardClosingRuleTypes),
    closingDay: z.number().int().nullable(),
    closingOffsetDays: z.number().int().nullable(),
    closingOffsetMode: z.enum(cardClosingOffsetModes).nullable(),
    dueDay: z.number().int(),
    limit: z.number(),
    logo: z.string().nullable(),
    note: z.string().nullable(),
    invoiceSummary: CardInvoiceSummarySchema,
    cycleSpending: z.object({
      startDate: z.iso.date(),
      endDate: z.iso.date(),
      openingAmount: z.number(),
      totalAmount: z.number(),
      peakDay: CardCyclePeakDaySchema.nullable(),
      comparison: CardCycleComparisonSchema.nullable(),
      peopleComparisons: z.array(
        z.object({
          personId: z.uuid(),
          openingAmount: z.number(),
          totalAmount: z.number(),
          peakDay: CardCyclePeakDaySchema.nullable(),
          comparison: CardCycleComparisonSchema.nullable(),
          daily: z.array(CardCycleDailyEntrySchema),
        }),
      ),
      daily: z.array(CardCycleDailyEntrySchema),
    }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("CardOutput");

export type CreateCardInput = z.infer<typeof CreateCardInputSchema>;
export type ReplaceCardInput = z.infer<typeof ReplaceCardInputSchema>;
export type UpdateCardInput = z.infer<typeof UpdateCardInputSchema>;
export type CardInvoicePeriodOutput = z.infer<typeof CardInvoicePeriodOutputSchema>;
export type CardInvoiceHistoryOutput = z.infer<typeof CardInvoiceHistoryOutputSchema>;
export type CardOutput = z.infer<typeof CardOutputSchema>;
