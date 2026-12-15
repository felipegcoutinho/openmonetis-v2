import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import { CompanionDeviceAuthenticationErrorSchema } from "@openmonetis/validators/device-tokens";
import {
  ClearInboxItemsOutputSchema,
  ClearInboxItemsQuerySchema,
  CompanionInboxAcceptedOutputSchema,
  CompanionInboxBatchInputSchema,
  CompanionInboxBatchOutputSchema,
  CompanionInboxErrorSchema,
  CompanionInboxItemInputSchema,
  ConfirmSuggestedInboxItemsInputSchema,
  ConfirmSuggestedInboxItemsOutputSchema,
  DiscardInboxItemsInputSchema,
  DiscardInboxItemsOutputSchema,
  InboxItemOutputSchema,
  InboxItemParamsSchema,
  InboxItemSummaryOutputSchema,
  InboxMatchesOutputSchema,
  InboxMatchStatusOutputSchema,
  InboxMatchStatusQuerySchema,
  InboxPageOutputSchema,
  InboxSnapshotOutputSchema,
  InboxSnapshotQuerySchema,
  InboxSuggestedConfirmationsOutputSchema,
  InboxSuggestedConfirmationsQuerySchema,
  ListInboxItemsQuerySchema,
  ProcessInboxItemInputSchema,
} from "@openmonetis/validators/inbox";
import {
  TransactionInputSchema,
  TransactionOutputSchema,
} from "@openmonetis/validators/transactions";
import type { IdempotencyService } from "../services/idempotency.service";
import type { InboxService } from "../services/inbox.service";
import type { ApiVariables } from "../types/context";
import {
  companionValidationHook,
  ErrorResponseSchema as errorSchema,
  validationHook,
} from "../utils/openapi";

const errorResponses = {
  400: { description: "Invalid request", content: { "application/json": { schema: errorSchema } } },
  401: {
    description: "Authentication required",
    content: { "application/json": { schema: errorSchema } },
  },
  404: {
    description: "Inbox item not found",
    content: { "application/json": { schema: errorSchema } },
  },
  409: {
    description: "Inbox state conflict",
    content: { "application/json": { schema: errorSchema } },
  },
} as const;

export function createInboxRoute(
  service: InboxService,
  options: { idempotency?: IdempotencyService } = {},
) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Inbox"],
      request: { query: ListInboxItemsQuerySchema },
      responses: {
        200: {
          description: "Paginated inbox items",
          content: {
            "application/json": {
              schema: z.object({ data: InboxPageOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(ok(await service.list(context.req.valid("query"), context.get("userId"))), 200),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/snapshot",
      tags: ["Inbox"],
      request: { query: InboxSnapshotQuerySchema },
      responses: {
        200: {
          description: "Pending inbox dashboard snapshot",
          content: {
            "application/json": {
              schema: z.object({ data: InboxSnapshotOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.snapshot(context.get("userId"), context.req.valid("query").limit)),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/matches",
      tags: ["Inbox"],
      request: { query: InboxMatchStatusQuerySchema },
      responses: {
        200: {
          description:
            "Whether each pending capture of a list page has existing transactions that may correspond",
          content: {
            "application/json": {
              schema: z.object({ data: InboxMatchStatusOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.listMatchStatuses(context.req.valid("query").ids, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/suggested-confirmations",
      tags: ["Inbox"],
      request: { query: InboxSuggestedConfirmationsQuerySchema },
      responses: {
        200: {
          description:
            "Preview pending inbox captures ready for batch confirmation based on active rules",
          content: {
            "application/json": {
              schema: z.object({
                data: InboxSuggestedConfirmationsOutputSchema,
                error: z.null(),
              }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.previewSuggestedConfirmations(
            context.req.valid("query"),
            context.get("userId"),
          ),
        ),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/confirm-suggested",
      tags: ["Inbox"],
      request: {
        headers: z.object({
          "idempotency-key": z.string().optional().openapi({
            description:
              "Optional client-generated key (8-128 chars) so retries do not duplicate batch confirmation.",
          }),
        }),
        body: {
          required: true,
          content: { "application/json": { schema: ConfirmSuggestedInboxItemsInputSchema } },
        },
      },
      responses: {
        200: {
          description:
            "Confirm suggested pending inbox captures in batch with per-item revalidation",
          content: {
            "application/json": {
              schema: z.object({
                data: ConfirmSuggestedInboxItemsOutputSchema,
                error: z.null(),
              }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) => {
      const body = context.req.valid("json");
      const userId = context.get("userId");
      const rawKey = context.req.header("idempotency-key");

      if (!options.idempotency) {
        return context.json(ok(await service.confirmSuggested(body.ids, userId)), 200);
      }

      const result = await options.idempotency.execute({
        userId,
        scope: "POST:/inbox/confirm-suggested",
        rawKey,
        payload: body,
        statusCode: 200,
        run: () => service.confirmSuggested(body.ids, userId),
      });

      if (result.replayed) context.header("Idempotency-Replayed", "true");
      return context.json(ok(result.body), 200);
    },
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      tags: ["Inbox"],
      request: { params: InboxItemParamsSchema },
      responses: {
        200: {
          description: "Inbox item details including the original notification",
          content: {
            "application/json": {
              schema: z.object({ data: InboxItemOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.get(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/discard",
      tags: ["Inbox"],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: DiscardInboxItemsInputSchema } },
        },
      },
      responses: {
        200: {
          description: "Discard several pending inbox items at once",
          content: {
            "application/json": {
              schema: z.object({ data: DiscardInboxItemsOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.discardMany(context.req.valid("json").ids, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/{id}/matches",
      tags: ["Inbox"],
      request: { params: InboxItemParamsSchema },
      responses: {
        200: {
          description:
            "Existing transactions that may correspond to a pending capture, best ranked first",
          content: {
            "application/json": {
              schema: z.object({ data: InboxMatchesOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.listMatches(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  // unlink: returns a capture reconciled with an existing transaction to pending, keeping it.
  for (const action of ["discard", "restore", "unlink"] as const) {
    route.openapi(
      createRoute({
        method: "post",
        path: `/{id}/${action}`,
        tags: ["Inbox"],
        request: { params: InboxItemParamsSchema },
        responses: {
          200: {
            description: `${action} inbox item`,
            content: {
              "application/json": {
                schema: z.object({ data: InboxItemSummaryOutputSchema, error: z.null() }),
              },
            },
          },
          ...errorResponses,
        },
      }),
      async (context) =>
        context.json(
          ok(await service[action](context.req.valid("param").id, context.get("userId"))),
          200,
        ),
    );
  }

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/confirm",
      tags: ["Inbox"],
      request: {
        params: InboxItemParamsSchema,
        headers: z.object({
          "idempotency-key": z.string().optional().openapi({
            description:
              "Optional client-generated key (8-128 chars) so retries do not duplicate confirmation.",
          }),
        }),
        body: {
          required: true,
          content: { "application/json": { schema: TransactionInputSchema } },
        },
      },
      responses: {
        201: {
          description: "Create a transaction and process the inbox item atomically",
          content: {
            "application/json": {
              schema: z.object({ data: TransactionOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) => {
      const id = context.req.valid("param").id;
      const body = context.req.valid("json");
      const userId = context.get("userId");
      const rawKey = context.req.header("idempotency-key");

      if (!options.idempotency) {
        return context.json(ok(await service.confirm(id, body, userId)), 201);
      }

      const result = await options.idempotency.execute({
        userId,
        scope: `POST:/inbox/${id}/confirm`,
        rawKey,
        payload: body,
        statusCode: 201,
        run: () => service.confirm(id, body, userId),
      });

      if (result.replayed) context.header("Idempotency-Replayed", "true");
      return context.json(ok(result.body), 201);
    },
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/process",
      tags: ["Inbox"],
      request: {
        params: InboxItemParamsSchema,
        body: {
          required: true,
          content: { "application/json": { schema: ProcessInboxItemInputSchema } },
        },
      },
      responses: {
        200: {
          description: "Link an owned transaction and mark the inbox item as processed",
          content: {
            "application/json": {
              schema: z.object({ data: InboxItemSummaryOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.process(
            context.req.valid("param").id,
            context.req.valid("json").transactionId,
            context.get("userId"),
          ),
        ),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/",
      tags: ["Inbox"],
      request: { query: ClearInboxItemsQuerySchema },
      responses: {
        200: {
          description: "Delete all processed or discarded inbox items",
          content: {
            "application/json": {
              schema: z.object({ data: ClearInboxItemsOutputSchema, error: z.null() }),
            },
          },
        },
        400: errorResponses[400],
        401: errorResponses[401],
      },
    }),
    async (context) =>
      context.json(
        ok(await service.clear(context.req.valid("query").status, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Inbox"],
      request: { params: InboxItemParamsSchema },
      responses: {
        200: {
          description: "Delete a processed or discarded inbox item",
          content: {
            "application/json": {
              schema: z.object({ data: z.object({ id: z.uuid() }), error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.remove(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  return route;
}

export function createCompanionInboxRoute(service: Pick<InboxService, "ingest" | "ingestBatch">) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({
    defaultHook: companionValidationHook,
  });

  route.openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Companion compatibility"],
      security: [{ deviceBearer: [] }],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: CompanionInboxItemInputSchema } },
        },
      },
      responses: {
        201: {
          description: "Notification accepted idempotently",
          content: {
            "application/json": {
              schema: CompanionInboxAcceptedOutputSchema,
            },
          },
        },
        400: companionCompatibilityError("Invalid notification"),
        401: {
          description: "Invalid token",
          content: {
            "application/json": { schema: CompanionDeviceAuthenticationErrorSchema },
          },
        },
        409: companionCompatibilityError("Idempotency conflict"),
        413: companionCompatibilityError("Payload too large"),
        429: companionCompatibilityError("Too many requests"),
        500: companionCompatibilityError("Internal error"),
      },
    }),
    async (context) => {
      const result = await service.ingest(context.req.valid("json"), {
        deviceTokenId: context.get("deviceTokenId"),
        userId: context.get("userId"),
      });
      return context.json(
        {
          id: result.id,
          clientId: result.clientId,
          message: result.duplicate ? "Notificação já recebida" : "Notificação recebida",
        },
        201,
      );
    },
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/batch",
      tags: ["Companion compatibility"],
      security: [{ deviceBearer: [] }],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: CompanionInboxBatchInputSchema } },
        },
      },
      responses: {
        201: {
          description: "Notification batch accepted idempotently",
          content: {
            "application/json": {
              schema: CompanionInboxBatchOutputSchema,
            },
          },
        },
        400: companionCompatibilityError("Invalid notification batch"),
        401: {
          description: "Invalid token",
          content: {
            "application/json": { schema: CompanionDeviceAuthenticationErrorSchema },
          },
        },
        413: companionCompatibilityError("Payload too large"),
        429: companionCompatibilityError("Too many requests"),
        500: companionCompatibilityError("Internal error"),
      },
    }),
    async (context) => {
      const results = await service.ingestBatch(context.req.valid("json").items, {
        deviceTokenId: context.get("deviceTokenId"),
        userId: context.get("userId"),
      });
      const success = results.filter((result) => result.success).length;
      const failed = results.length - success;
      return context.json(
        {
          message: `${success} notificações processadas${failed ? `, ${failed} falharam` : ""}`,
          total: results.length,
          success,
          failed,
          results,
        },
        201,
      );
    },
  );

  return route;
}

function companionCompatibilityError(description: string) {
  return {
    description,
    content: { "application/json": { schema: CompanionInboxErrorSchema } },
  } as const;
}
