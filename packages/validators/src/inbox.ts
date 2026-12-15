import { z } from "@hono/zod-openapi";
import {
  inboxBatchMaximumSize,
  inboxClearableStatuses,
  inboxClientIdMaximumLength,
  inboxItemResolutions,
  inboxItemStatuses,
  inboxOriginalTextMaximumLength,
  inboxOriginalTitleMaximumLength,
  inboxParsedNameMaximumLength,
  inboxSourceAppMaximumLength,
  inboxSourceAppNameMaximumLength,
  inboxSuggestedConfirmationSkipReasons,
  inboxSuggestedConfirmMaximumItems,
} from "@openmonetis/domain/inbox";
import { reconciliationStatuses } from "@openmonetis/domain/reconciliation";
import { paymentMethods, transactionTypes } from "@openmonetis/domain/transactions";

const optionalTrimmedString = (maximumLength: number) =>
  z.string().trim().min(1).max(maximumLength).nullish();

export const CompanionInboxItemInputSchema = z
  .object({
    sourceApp: z
      .string()
      .trim()
      .min(1)
      .max(inboxSourceAppMaximumLength)
      .regex(/^[A-Za-z0-9._-]+$/),
    sourceAppName: optionalTrimmedString(inboxSourceAppNameMaximumLength),
    originalTitle: optionalTrimmedString(inboxOriginalTitleMaximumLength),
    originalText: z.string().trim().min(1).max(inboxOriginalTextMaximumLength),
    notificationTimestamp: z.iso.datetime({ offset: true }),
    timestampFormatVersion: z.literal(2).optional(),
    parsedName: optionalTrimmedString(inboxParsedNameMaximumLength),
    parsedAmount: z.number().positive().multipleOf(0.01).max(999_999_999.99).nullish(),
    clientId: optionalTrimmedString(inboxClientIdMaximumLength),
  })
  .strict()
  .openapi("CompanionInboxItemInput");

export const CompanionInboxBatchInputSchema = z
  .object({ items: z.array(CompanionInboxItemInputSchema).min(1).max(inboxBatchMaximumSize) })
  .strict()
  .openapi("CompanionInboxBatchInput");

export const CompanionInboxAcceptedOutputSchema = z
  .object({
    id: z.uuid(),
    clientId: z.string().nullable(),
    message: z.string(),
  })
  .openapi("CompanionInboxAccepted");

export const CompanionInboxBatchResultSchema = z
  .object({
    clientId: z.string().nullable(),
    serverId: z.uuid().nullable(),
    success: z.boolean(),
    error: z.string().nullable(),
  })
  .openapi("CompanionInboxBatchResult");

export const CompanionInboxBatchOutputSchema = z
  .object({
    message: z.string(),
    total: z.number().int(),
    success: z.number().int(),
    failed: z.number().int(),
    results: z.array(CompanionInboxBatchResultSchema),
  })
  .openapi("CompanionInboxBatch");

export const CompanionInboxErrorSchema = z
  .object({ error: z.string() })
  .openapi("CompanionInboxError");

export const ListInboxItemsQuerySchema = z
  .object({
    status: z.enum(inboxItemStatuses).default("pending"),
    sourceAppName: z.string().trim().min(1).max(inboxSourceAppNameMaximumLength).optional(),
    notificationDate: z.iso.date().optional(),
    ruleId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .openapi("ListInboxItemsQuery");

export const InboxSnapshotQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(6).default(4) })
  .openapi("InboxSnapshotQuery");

export const InboxItemParamsSchema = z
  .object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) })
  .openapi("InboxItemParams");

export const DiscardInboxItemsInputSchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(100),
  })
  .openapi("DiscardInboxItemsInput");

export const DiscardInboxItemsOutputSchema = z
  .object({
    discardedCount: z.number().int().nonnegative(),
  })
  .openapi("DiscardInboxItemsOutput");

export const ClearInboxItemsQuerySchema = z
  .object({ status: z.enum(inboxClearableStatuses) })
  .openapi("ClearInboxItemsQuery");

export const ClearInboxItemsOutputSchema = z
  .object({
    status: z.enum(inboxClearableStatuses),
    deletedCount: z.number().int().nonnegative(),
  })
  .openapi("ClearInboxItemsOutput");

export const ProcessInboxItemInputSchema = z
  .object({ transactionId: z.uuid() })
  .strict()
  .openapi("ProcessInboxItemInput");

export const InboxItemSummaryOutputSchema = z
  .object({
    id: z.uuid(),
    sourceAppName: z.string().nullable(),
    originalText: z.string(),
    notificationTimestamp: z.iso.datetime(),
    parsedName: z.string().nullable(),
    parsedAmount: z.number().nullable(),
    status: z.enum(inboxItemStatuses),
    transactionId: z.uuid().nullable(),
    resolution: z.enum(inboxItemResolutions).nullable().openapi({
      description:
        "How a processed capture was resolved: created a transaction or reconciled with an existing one",
    }),
    processedAt: z.iso.datetime().nullable(),
    discardedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("InboxItemSummary");

export const InboxMatchesOutputSchema = z
  .object({
    status: z.enum(reconciliationStatuses).openapi({
      description:
        "none: no candidate; single: one candidate stands out; multiple: the user must choose",
    }),
    candidates: z.array(
      z.object({
        transactionId: z.uuid(),
        name: z.string(),
        type: z.enum(transactionTypes),
        paymentMethod: z.enum(paymentMethods).nullable(),
        amount: z.number().nonnegative().openapi({ description: "Expected amount, unsigned" }),
        purchaseDate: z.iso.date(),
        isSettled: z.boolean(),
        settledAmount: z.number().nonnegative().nullable(),
        settledDate: z.iso.date().nullable(),
        accountName: z.string().nullable(),
        cardName: z.string().nullable(),
        referenceDate: z.iso.date().openapi({
          description: "Purchase or settlement date of the transaction closest to the capture",
        }),
        dayDistance: z.number().int().nonnegative().openapi({
          description: "Days between the capture and the transaction date used for the match",
        }),
      }),
    ),
  })
  .openapi("InboxMatches");

/** At most one list page of pending captures is checked at a time. */
export const inboxMatchStatusMaximumItems = 100;

export const InboxMatchStatusQuerySchema = z
  .object({
    ids: z
      .string()
      .transform((value) => [...new Set(value.split(",").filter(Boolean))])
      .pipe(z.array(z.uuid()).min(1).max(inboxMatchStatusMaximumItems))
      .openapi({
        param: { name: "ids", in: "query" },
        description: "Comma-separated ids of pending captures, such as one list page",
      }),
  })
  .openapi("InboxMatchStatusQuery");

export const InboxMatchStatusOutputSchema = z
  .object({
    items: z.array(
      z.object({
        id: z.uuid(),
        status: z.enum(reconciliationStatuses),
        candidateCount: z.number().int().nonnegative(),
      }),
    ),
  })
  .openapi("InboxMatchStatus");

export const InboxItemOutputSchema = InboxItemSummaryOutputSchema.extend({
  sourceApp: z.string(),
  originalTitle: z.string().nullable(),
}).openapi("InboxItem");

export const InboxStatusCountsOutputSchema = z
  .object({
    pending: z.number().int().nonnegative(),
    processed: z.number().int().nonnegative(),
    discarded: z.number().int().nonnegative(),
  })
  .openapi("InboxStatusCounts");

export const InboxPendingSummaryOutputSchema = z
  .object({
    totalAmount: z.number().nonnegative(),
    pendingCount: z.number().int().nonnegative(),
    sources: z.array(
      z.object({
        id: z.uuid(),
        kind: z.enum(["account", "card"]),
        name: z.string(),
        logo: z.string().nullable(),
        amount: z.number().nonnegative(),
        count: z.number().int().nonnegative(),
      }),
    ),
    unidentifiedAmount: z.number().nonnegative(),
    unidentifiedCount: z.number().int().nonnegative(),
  })
  .openapi("InboxPendingSummary");

export const InboxPageOutputSchema = z
  .object({
    items: z.array(InboxItemSummaryOutputSchema),
    sourceApps: z.array(z.string()),
    notificationDates: z.array(z.iso.date()),
    counts: InboxStatusCountsOutputSchema,
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().positive(),
    pendingSummary: InboxPendingSummaryOutputSchema,
  })
  .openapi("InboxPage");

export const InboxSnapshotOutputSchema = z
  .object({
    pendingCount: z.number().int().nonnegative(),
    recentItems: z.array(
      InboxItemSummaryOutputSchema.pick({
        id: true,
        sourceAppName: true,
        parsedName: true,
        parsedAmount: true,
        notificationTimestamp: true,
      }),
    ),
  })
  .openapi("InboxSnapshot");

export const InboxSuggestedConfirmationsQuerySchema = z
  .object({
    sourceAppName: z.string().trim().min(1).max(inboxSourceAppNameMaximumLength).optional(),
    notificationDate: z.iso.date().optional(),
    ruleId: z.uuid().optional(),
  })
  .openapi("InboxSuggestedConfirmationsQuery");

export const InboxSuggestedConfirmationItemOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    amount: z.number().positive(),
    purchaseDate: z.iso.date(),
    notificationTimestamp: z.iso.datetime(),
    sourceAppName: z.string().nullable(),
    source: z.object({
      id: z.uuid(),
      kind: z.enum(["account", "card"]),
      name: z.string(),
      logo: z.string().nullable(),
    }),
    paymentMethod: z.enum(["credit_card", "pix"]),
    isSettled: z.boolean().nullable(),
    category: z.object({ id: z.uuid(), name: z.string() }).nullable(),
    person: z.object({ id: z.uuid(), name: z.string() }),
    usedDefaultPerson: z.boolean(),
    appliedRules: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        fields: z.array(z.enum(["categoryId", "personId"])),
      }),
    ),
  })
  .openapi("InboxSuggestedConfirmationItem");

export const InboxSuggestedConfirmationSkippedItemOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string().nullable(),
    amount: z.number().nullable(),
    sourceAppName: z.string().nullable(),
    reason: z.enum(inboxSuggestedConfirmationSkipReasons),
  })
  .openapi("InboxSuggestedConfirmationSkippedItem");

export const InboxSuggestedConfirmationsOutputSchema = z
  .object({
    items: z.array(InboxSuggestedConfirmationItemOutputSchema),
    skippedItems: z.array(InboxSuggestedConfirmationSkippedItemOutputSchema),
    totalPendingEvaluated: z.number().int().nonnegative(),
    skippedCount: z.number().int().nonnegative(),
    skippedByReason: z.partialRecord(
      z.enum(inboxSuggestedConfirmationSkipReasons),
      z.number().int().nonnegative(),
    ),
    hasMore: z.boolean(),
  })
  .openapi("InboxSuggestedConfirmations");

export const ConfirmSuggestedInboxItemsInputSchema = z
  .object({
    ids: z.array(z.uuid()).min(1).max(inboxSuggestedConfirmMaximumItems),
  })
  .strict()
  .openapi("ConfirmSuggestedInboxItemsInput");

export const ConfirmSuggestedInboxItemsOutputSchema = z
  .object({
    confirmed: z.array(
      z.object({
        id: z.uuid(),
        transactionId: z.uuid(),
        name: z.string(),
        amount: z.number().positive(),
      }),
    ),
    failed: z.array(
      z.object({
        id: z.uuid(),
        reason: z.string(),
      }),
    ),
    confirmedCount: z.number().int().nonnegative(),
    failedCount: z.number().int().nonnegative(),
  })
  .openapi("ConfirmSuggestedInboxItemsOutput");

export type CompanionInboxItemInput = z.infer<typeof CompanionInboxItemInputSchema>;
export type ClearInboxItemsOutput = z.infer<typeof ClearInboxItemsOutputSchema>;
export type InboxMatchesOutput = z.infer<typeof InboxMatchesOutputSchema>;
export type InboxMatchStatusOutput = z.infer<typeof InboxMatchStatusOutputSchema>;
export type ListInboxItemsQuery = z.infer<typeof ListInboxItemsQuerySchema>;
export type InboxItemOutput = z.infer<typeof InboxItemOutputSchema>;
export type InboxItemSummaryOutput = z.infer<typeof InboxItemSummaryOutputSchema>;
export type InboxPageOutput = z.infer<typeof InboxPageOutputSchema>;
export type InboxSnapshotOutput = z.infer<typeof InboxSnapshotOutputSchema>;
export type DiscardInboxItemsOutput = z.infer<typeof DiscardInboxItemsOutputSchema>;
export type InboxSuggestedConfirmationsQuery = z.infer<
  typeof InboxSuggestedConfirmationsQuerySchema
>;
export type InboxSuggestedConfirmationItemOutput = z.infer<
  typeof InboxSuggestedConfirmationItemOutputSchema
>;
export type InboxSuggestedConfirmationsOutput = z.infer<
  typeof InboxSuggestedConfirmationsOutputSchema
>;
export type ConfirmSuggestedInboxItemsInput = z.infer<typeof ConfirmSuggestedInboxItemsInputSchema>;
export type ConfirmSuggestedInboxItemsOutput = z.infer<
  typeof ConfirmSuggestedInboxItemsOutputSchema
>;
