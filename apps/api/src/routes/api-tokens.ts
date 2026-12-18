import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import {
  ApiTokenOutputSchema,
  ApiTokenParamsSchema,
  CreateApiTokenInputSchema,
  CreatedApiTokenOutputSchema,
} from "@openmonetis/validators/api-tokens";
import type { ApiTokensService } from "../services/api-tokens.service";
import type { ApiVariables } from "../types/context";
import { ErrorResponseSchema as errorSchema, validationHook } from "../utils/openapi";

const errorResponses = {
  400: { description: "Invalid request", content: { "application/json": { schema: errorSchema } } },
  401: {
    description: "Authentication required",
    content: { "application/json": { schema: errorSchema } },
  },
  404: { description: "Token not found", content: { "application/json": { schema: errorSchema } } },
  409: {
    description: "Active API token limit reached",
    content: { "application/json": { schema: errorSchema } },
  },
} as const;

export function createApiTokensRoute(service: ApiTokensService) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["API tokens"],
      responses: {
        200: {
          description: "Active API tokens",
          content: {
            "application/json": {
              schema: z.object({ data: z.array(ApiTokenOutputSchema), error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) => context.json(ok(await service.list(context.get("userId"))), 200),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["API tokens"],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: CreateApiTokenInputSchema } },
        },
      },
      responses: {
        201: {
          description: "API token created; the secret is returned only once",
          content: {
            "application/json": {
              schema: z.object({ data: CreatedApiTokenOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(ok(await service.create(context.req.valid("json"), context.get("userId"))), 201),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/rotate",
      tags: ["API tokens"],
      request: { params: ApiTokenParamsSchema },
      responses: {
        201: {
          description:
            "API token replaced; the previous token stops working and the new secret is returned only once",
          content: {
            "application/json": {
              schema: z.object({ data: CreatedApiTokenOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.rotate(context.req.valid("param").id, context.get("userId"))),
        201,
      ),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["API tokens"],
      request: { params: ApiTokenParamsSchema },
      responses: {
        200: {
          description: "API token revoked",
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
        ok(await service.revoke(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  return route;
}
