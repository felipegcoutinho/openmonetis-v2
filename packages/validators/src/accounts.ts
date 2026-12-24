import { z } from "@hono/zod-openapi";
import { accountTypes } from "@openmonetis/domain/accounts";
import { DateInputSchema, PeriodInputSchema } from "./date-range";

const AmountSchema = z.number().finite().multipleOf(0.01).min(-9999999999.99).max(9999999999.99);

const DateSchema = DateInputSchema;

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

export const CreateAccountInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(accountTypes),
    logo: LogoSchema,
    note: z.string().trim().max(1000).nullable().optional(),
    excludeFromBalance: z.boolean().default(false),
    allowNegativeBalance: z.boolean().default(false).openapi({
      description: "Transfers from this account may leave its balance below zero",
    }),
  })
  .openapi("CreateAccountInput");

export const ReplaceAccountInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(accountTypes),
    logo: LogoSchema,
    note: z.string().trim().max(1000).nullable().optional(),
    excludeFromBalance: z.boolean(),
    allowNegativeBalance: z.boolean().optional().openapi({
      description:
        "Transfers from this account may leave its balance below zero; kept when omitted",
    }),
    isArchived: z.boolean(),
  })
  .openapi("ReplaceAccountInput");

export const UpdateAccountInputSchema = ReplaceAccountInputSchema.partial()
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Provide at least one field to update",
  )
  .openapi("UpdateAccountInput");

export const AdjustAccountBalanceInputSchema = z
  .object({
    balance: AmountSchema,
    date: DateSchema,
  })
  .openapi("AdjustAccountBalanceInput");

export const AccountBalanceAdjustmentPreviewSchema = z
  .object({
    currentBalance: z.number().finite(),
    desiredBalance: z.number().finite(),
    adjustmentAmount: z.number().finite(),
    date: z.iso.date(),
  })
  .openapi("AccountBalanceAdjustmentPreview");
export type AccountBalanceAdjustmentPreview = z.infer<typeof AccountBalanceAdjustmentPreviewSchema>;

export const AddAccountYieldInputSchema = z
  .discriminatedUnion("mode", [
    z.object({
      mode: z.literal("amount"),
      amount: AmountSchema.positive(),
      date: DateSchema,
    }),
    z.object({
      mode: z.literal("currentBalance"),
      balance: AmountSchema,
      date: DateSchema,
    }),
  ])
  .openapi("AddAccountYieldInput");

export const AccountParamsSchema = z
  .object({
    id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
  })
  .openapi("AccountParams");

export const AccountPeriodQuerySchema = z
  .object({
    period: PeriodInputSchema.optional().openapi({
      param: { name: "period", in: "query" },
      example: "2026-07",
    }),
  })
  .openapi("AccountPeriodQuery");

export const AccountPeriodSummarySchema = z
  .object({
    period: CalendarPeriodSchema,
    openingBalance: z.number(),
    income: z.number().nonnegative(),
    expenses: z.number().nonnegative(),
    netAmount: z.number(),
    balance: z.number(),
  })
  .openapi("AccountPeriodSummary");

const AccountFlowEntrySchema = z.object({
  income: z.number().nonnegative(),
  expenses: z.number().nonnegative(),
  balance: z.number(),
});

export const AccountCashFlowOutputSchema = z
  .object({
    period: CalendarPeriodSchema,
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    openingBalance: z.number(),
    outsideMonthAmount: z.number(),
    daily: z.array(AccountFlowEntrySchema.extend({ date: z.iso.date() })),
    history: z.object({
      endPeriod: CalendarPeriodSchema,
      items: z.array(
        AccountFlowEntrySchema.extend({
          period: CalendarPeriodSchema,
        }),
      ),
    }),
  })
  .openapi("AccountCashFlowOutput");

export const AccountOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    type: z.enum(accountTypes),
    logo: z.string().nullable(),
    note: z.string().nullable(),
    excludeFromBalance: z.boolean(),
    allowNegativeBalance: z.boolean(),
    isArchived: z.boolean(),
    summary: AccountPeriodSummarySchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("AccountOutput");

export const AccountBalanceAdjustmentOutputSchema = z
  .object({
    account: AccountOutputSchema,
    adjustmentCreated: z.boolean(),
  })
  .openapi("AccountBalanceAdjustmentOutput");

export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>;
export type ReplaceAccountInput = z.infer<typeof ReplaceAccountInputSchema>;
export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>;
export type AdjustAccountBalanceInput = z.infer<typeof AdjustAccountBalanceInputSchema>;
export type AddAccountYieldInput = z.infer<typeof AddAccountYieldInputSchema>;
export type AccountOutput = z.infer<typeof AccountOutputSchema>;
export type AccountCashFlowOutput = z.infer<typeof AccountCashFlowOutputSchema>;
export type AccountBalanceAdjustmentOutput = z.infer<typeof AccountBalanceAdjustmentOutputSchema>;
