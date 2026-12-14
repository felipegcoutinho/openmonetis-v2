import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import {
  CreatedMobilePairingCodeOutputSchema,
  CreateMobilePairingCodeInputSchema,
  ExchangeMobilePairingCodeInputSchema,
  ExchangeMobilePairingCodeOutputSchema,
  MobilePairingCodeParamsSchema,
  MobilePairingStatusOutputSchema,
  MobileSessionOutputSchema,
  MobileSessionParamsSchema,
} from "@openmonetis/validators/mobile-pairing";
import type { MobilePairingService } from "../services/mobile-pairing.service";
import type { ApiVariables } from "../types/context";
import { ErrorResponseSchema as errorSchema, validationHook } from "../utils/openapi";

const errorResponses = {
  400: { description: "Invalid request", content: { "application/json": { schema: errorSchema } } },
  401: {
    description: "Authentication required",
    content: { "application/json": { schema: errorSchema } },
  },
  404: {
    description: "Resource not found",
    content: { "application/json": { schema: errorSchema } },
  },
  409: {
    description: "Pending pairing limit reached",
    content: { "application/json": { schema: errorSchema } },
  },
} as const;

export function createMobilePairingRoute(service: MobilePairingService) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Mobile pairing"],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: CreateMobilePairingCodeInputSchema } },
        },
      },
      responses: {
        201: {
          description: "Short-lived, single-use pairing code created; secret is returned only once",
          content: {
            "application/json": {
              schema: z.object({ data: CreatedMobilePairingCodeOutputSchema, error: z.null() }),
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
      method: "get",
      path: "/sessions",
      tags: ["Mobile pairing"],
      responses: {
        200: {
          description: "Active sessions opened through mobile pairing",
          content: {
            "application/json": {
              schema: z.object({ data: z.array(MobileSessionOutputSchema), error: z.null() }),
            },
          },
        },
        401: errorResponses[401],
      },
    }),
    async (context) => context.json(ok(await service.listSessions(context.get("userId"))), 200),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/sessions/{id}",
      tags: ["Mobile pairing"],
      request: { params: MobileSessionParamsSchema },
      responses: {
        200: {
          description: "Mobile session revoked",
          content: {
            "application/json": {
              schema: z.object({ data: z.object({ id: z.uuid() }), error: z.null() }),
            },
          },
        },
        400: errorResponses[400],
        401: errorResponses[401],
        404: errorResponses[404],
      },
    }),
    async (context) =>
      context.json(
        ok(await service.revokeSession(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      tags: ["Mobile pairing"],
      request: { params: MobilePairingCodeParamsSchema },
      responses: {
        200: {
          description: "Pairing code status without exposing the secret",
          content: {
            "application/json": {
              schema: z.object({ data: MobilePairingStatusOutputSchema, error: z.null() }),
            },
          },
        },
        400: errorResponses[400],
        401: errorResponses[401],
        404: errorResponses[404],
      },
    }),
    async (context) =>
      context.json(
        ok(await service.getStatus(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  return route;
}

export function createMobileAuthRoute(service: MobilePairingService) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "post",
      path: "/pair/exchange",
      tags: ["Mobile pairing"],
      security: [],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: ExchangeMobilePairingCodeInputSchema } },
        },
      },
      responses: {
        200: {
          description: "Pairing code exchanged for a revocable Better Auth bearer session",
          content: {
            "application/json": {
              schema: z.object({ data: ExchangeMobilePairingCodeOutputSchema, error: z.null() }),
            },
          },
        },
        400: errorResponses[400],
        401: {
          description: "Invalid or expired pairing code",
          content: { "application/json": { schema: errorSchema } },
        },
        429: {
          description: "Too many pairing attempts",
          content: { "application/json": { schema: errorSchema } },
        },
      },
    }),
    async (context) => {
      const exchanged = await service.exchange(context.req.valid("json"), {
        userAgent: context.req.header("user-agent") ?? null,
      });
      return context.json(ok(exchanged), 200);
    },
  );

  return route;
}
