import { z } from "@hono/zod-openapi";
import {
  isAllowedMcpRedirectUri,
  mcpClientMaximumRedirectUris,
  mcpRedirectUriMaximumLength,
  normalizeMcpClientName,
} from "@openmonetis/domain/mcp-connections";

/**
 * The only fields a client may choose when it registers itself (RFC 7591). The rest is ignored and
 * set by the server, which the RFC allows.
 */
export const RegisterMcpClientInputSchema = z.object({
  client_name: z
    .string()
    .max(1_000)
    .nullish()
    .transform((value) => normalizeMcpClientName(value)),
  redirect_uris: z
    .array(z.string().refine(isAllowedMcpRedirectUri))
    .min(1)
    .max(mcpClientMaximumRedirectUris)
    .transform((uris) => [...new Set(uris)]),
});

export const McpConnectionParamsSchema = z
  .object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) })
  .openapi("McpConnectionParams");

export const McpClientParamsSchema = z
  .object({
    clientId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,128}$/)
      .openapi({ param: { name: "clientId", in: "path" } }),
  })
  .openapi("McpClientParams");

export const McpClientQuerySchema = z
  .object({ redirectUri: z.string().min(1).max(mcpRedirectUriMaximumLength) })
  .openapi("McpClientQuery");

const redirectTargetFields = { redirectHost: z.string(), isLocalClient: z.boolean() };

export const McpClientOutputSchema = z
  .object({ clientName: z.string().nullable(), ...redirectTargetFields })
  .openapi("McpClient");

export const McpConnectionOutputSchema = z
  .object({
    id: z.uuid(),
    clientName: z.string().nullable(),
    /** Every registered address, because the client can use any of them to come back. */
    redirectTargets: z.array(z.object(redirectTargetFields)),
    connectedAt: z.iso.datetime(),
    lastRenewedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .openapi("McpConnection");

export const McpConnectionsOutputSchema = z
  .object({
    serverUrl: z.url().nullable(),
    connections: z.array(McpConnectionOutputSchema),
  })
  .openapi("McpConnections");

export type RegisterMcpClientInput = z.infer<typeof RegisterMcpClientInputSchema>;
export type McpClientOutput = z.infer<typeof McpClientOutputSchema>;
export type McpConnectionOutput = z.infer<typeof McpConnectionOutputSchema>;
export type McpConnectionsOutput = z.infer<typeof McpConnectionsOutputSchema>;
