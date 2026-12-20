import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import {
  McpClientOutputSchema,
  McpClientParamsSchema,
  McpClientQuerySchema,
  McpConnectionParamsSchema,
  McpConnectionsOutputSchema,
} from "@openmonetis/validators/mcp-connections";
import type { McpConnectionsService } from "../services/mcp-connections.service";
import type { ApiVariables } from "../types/context";
import { errorResponse, validationHook } from "../utils/openapi";

const errorResponses = {
  400: errorResponse("Invalid request"),
  401: errorResponse("Authentication required"),
  404: errorResponse("Client or connection not found"),
} as const;

export function createMcpConnectionsRoute(
  service: Pick<McpConnectionsService, "list" | "getClient" | "revoke">,
) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["MCP connections"],
      responses: {
        200: {
          description: "MCP server address and the programs connected to it through OAuth",
          content: {
            "application/json": {
              schema: z.object({ data: McpConnectionsOutputSchema, error: z.null() }),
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
      method: "get",
      path: "/clients/{clientId}",
      tags: ["MCP connections"],
      request: { params: McpClientParamsSchema, query: McpClientQuerySchema },
      responses: {
        200: {
          description: "Program asking to connect, as shown on the consent screen",
          content: {
            "application/json": {
              schema: z.object({ data: McpClientOutputSchema, error: z.null() }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.getClient(
            context.req.valid("param").clientId,
            context.req.valid("query").redirectUri,
          ),
        ),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["MCP connections"],
      request: { params: McpConnectionParamsSchema },
      responses: {
        200: {
          description: "Connection and all its tokens revoked",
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
