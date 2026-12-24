import { z } from "@hono/zod-openapi";
import {
  debtAgreementDownPaymentNumber,
  debtEntryKinds,
  debtPaymentMethods,
  debtStatuses,
  maximumDebtAgreementInstallments,
  minimumDebtAgreementInstallments,
} from "@openmonetis/domain/debts";
import { DateInputSchema } from "./date-range";

const moneySchema = z.number().finite().positive().multipleOf(0.01).max(999_999_999.99);
const dateSchema = z.iso.date().regex(/^[1-9]\d{3}-/);
const noteSchema = z.string().trim().min(1).max(240).nullable();

export const DebtParamsSchema = z.object({
  id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
});

export const DebtInstallmentParamsSchema = DebtParamsSchema.extend({
  number: z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
      z.coerce
        .number()
        .int()
        .min(debtAgreementDownPaymentNumber)
        .max(maximumDebtAgreementInstallments),
    )
    .openapi({ param: { name: "number", in: "path" } }),
});

export const CreateDebtInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120).openapi({ example: "Loja Centro" }),
    originalAmount: moneySchema.openapi({ example: 800 }),
    originalDueDate: DateInputSchema.openapi({ example: "2024-03-10" }),
    currentBalance: moneySchema.optional().openapi({
      description: "What the creditor charges today; defaults to the original amount",
      example: 1350,
    }),
    recordedAsExpense: z.boolean().openapi({
      description:
        "Whether the spending is already recorded as an expense; when it is, payments only move the account",
    }),
    paymentCategoryId: z.uuid().nullable().optional(),
    note: noteSchema.optional(),
  })
  .strict()
  .openapi("CreateDebtInput");

export const UpdateDebtInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    paymentCategoryId: z.uuid().nullable().optional(),
    note: noteSchema.optional(),
  })
  .strict()
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "At least one field is required",
  )
  .openapi("UpdateDebtInput");

export const DebtBalanceUpdateInputSchema = z
  .object({ balance: moneySchema, date: DateInputSchema })
  .strict()
  .openapi("DebtBalanceUpdateInput");

const paymentFields = {
  date: DateInputSchema,
  accountId: z.uuid(),
  paymentMethod: z.enum(debtPaymentMethods),
  categoryId: z.uuid().nullable().optional().openapi({
    description: "Expense category of the payment; defaults to the debt's payment category",
  }),
};

export const DebtPaymentInputSchema = z
  .object({ amount: moneySchema, ...paymentFields })
  .strict()
  .openapi("DebtPaymentInput");

export const DebtInstallmentPaymentInputSchema = z
  .object(paymentFields)
  .strict()
  .openapi("DebtInstallmentPaymentInput");

export const DebtAgreementScheduleItemSchema = z
  .object({
    number: z
      .number()
      .int()
      .min(debtAgreementDownPaymentNumber)
      .max(maximumDebtAgreementInstallments),
    amount: moneySchema,
    dueDate: DateInputSchema,
  })
  .strict();

export const DebtAgreementInputSchema = z
  .object({
    totalAmount: moneySchema,
    installmentCount: z
      .number()
      .int()
      .min(minimumDebtAgreementInstallments)
      .max(maximumDebtAgreementInstallments),
    firstDueDate: DateInputSchema,
    downPaymentAmount: moneySchema.optional().openapi({
      description:
        "Optional down payment amount (separate from the monthly installments); the remaining balance is split evenly across installmentCount",
    }),
    downPaymentDueDate: DateInputSchema.optional().openapi({
      description:
        "Optional due date for the down payment; defaults to firstDueDate and must be on or before it",
    }),
    installments: z
      .array(DebtAgreementScheduleItemSchema)
      .min(minimumDebtAgreementInstallments)
      .max(maximumDebtAgreementInstallments + 1)
      .optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.downPaymentAmount !== undefined && input.downPaymentAmount >= input.totalAmount) {
      ctx.addIssue({
        code: "custom",
        path: ["downPaymentAmount"],
        message: "downPaymentAmount must be less than totalAmount",
      });
    }
    if (input.downPaymentDueDate !== undefined && input.downPaymentDueDate > input.firstDueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["downPaymentDueDate"],
        message: "downPaymentDueDate must be on or before firstDueDate",
      });
    }
    if (input.installments) {
      const numbers = new Set(input.installments.map((item) => item.number));
      if (numbers.size !== input.installments.length) {
        ctx.addIssue({
          code: "custom",
          path: ["installments"],
          message: "Duplicate installment numbers are not allowed",
        });
      }
      const downPayment = input.installments.find(
        (item) => item.number === debtAgreementDownPaymentNumber,
      );
      const firstInstallment = input.installments.find((item) => item.number === 1);
      if (downPayment && firstInstallment && downPayment.dueDate > firstInstallment.dueDate) {
        ctx.addIssue({
          code: "custom",
          path: ["installments"],
          message: "Down payment due date must be on or before the first installment due date",
        });
      }
    }
  })
  .openapi("DebtAgreementInput");

export const UpdateDebtAgreementInstallmentsInputSchema = z
  .object({
    installments: z
      .array(DebtAgreementScheduleItemSchema)
      .min(minimumDebtAgreementInstallments)
      .max(maximumDebtAgreementInstallments + 1),
  })
  .strict()
  .superRefine((input, ctx) => {
    const numbers = new Set(input.installments.map((item) => item.number));
    if (numbers.size !== input.installments.length) {
      ctx.addIssue({
        code: "custom",
        path: ["installments"],
        message: "Duplicate installment numbers are not allowed",
      });
    }
    const downPayment = input.installments.find(
      (item) => item.number === debtAgreementDownPaymentNumber,
    );
    const firstInstallment = input.installments.find((item) => item.number === 1);
    if (downPayment && firstInstallment && downPayment.dueDate > firstInstallment.dueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["installments"],
        message: "Down payment due date must be on or before the first installment due date",
      });
    }
  })
  .openapi("UpdateDebtAgreementInstallmentsInput");

const DebtInstallmentOutputSchema = z.object({
  number: z.number().int().nonnegative(),
  isDownPayment: z.boolean(),
  amount: z.number().positive(),
  dueDate: dateSchema,
  isPaid: z.boolean(),
  isOverdue: z.boolean(),
});

export const DebtEntryOutputSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(debtEntryKinds),
    amount: z.number().openapi({ description: "Signed effect on the balance" }),
    date: dateSchema,
    installmentNumber: z.number().int().nonnegative().nullable(),
    transactionId: z.uuid().nullable(),
    accountName: z.string().nullable(),
  })
  .openapi("DebtEntry");

export const DebtOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    note: z.string().nullable(),
    originalAmount: z.number().positive(),
    originalDueDate: dateSchema,
    recordedAsExpense: z.boolean(),
    paymentCategoryId: z.uuid().nullable(),
    paymentCategoryName: z.string().nullable(),
    status: z.enum(debtStatuses),
    balance: z.number().nonnegative(),
    accruedAmount: z.number(),
    agreementAdjustment: z.number(),
    paidAmount: z.number().nonnegative(),
    daysOverdue: z.number().int().nonnegative(),
    agreement: z
      .object({
        totalAmount: z.number().positive(),
        installmentCount: z.number().int().positive(),
        firstDueDate: dateSchema,
        installments: z.array(DebtInstallmentOutputSchema),
      })
      .nullable(),
    nextInstallment: DebtInstallmentOutputSchema.nullable(),
    overdueInstallmentCount: z.number().int().nonnegative(),
    entries: z.array(DebtEntryOutputSchema),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("Debt");

export const DebtsOutputSchema = z
  .object({
    items: z.array(DebtOutputSchema),
    totals: z.object({
      balance: z.number().nonnegative(),
      originalAmount: z.number().nonnegative(),
      accruedAmount: z.number(),
      paidAmount: z.number().nonnegative(),
      activeCount: z.number().int().nonnegative(),
    }),
  })
  .openapi("Debts");

export type CreateDebtInput = z.infer<typeof CreateDebtInputSchema>;
export type UpdateDebtInput = z.infer<typeof UpdateDebtInputSchema>;
export type DebtBalanceUpdateInput = z.infer<typeof DebtBalanceUpdateInputSchema>;
export type DebtPaymentInput = z.infer<typeof DebtPaymentInputSchema>;
export type DebtInstallmentPaymentInput = z.infer<typeof DebtInstallmentPaymentInputSchema>;
export type DebtAgreementInput = z.infer<typeof DebtAgreementInputSchema>;
export type UpdateDebtAgreementInstallmentsInput = z.infer<
  typeof UpdateDebtAgreementInstallmentsInputSchema
>;
export type DebtEntryOutput = z.infer<typeof DebtEntryOutputSchema>;
export type DebtOutput = z.infer<typeof DebtOutputSchema>;
export type DebtsOutput = z.infer<typeof DebtsOutputSchema>;
