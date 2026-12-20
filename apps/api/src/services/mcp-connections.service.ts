import type { ApiTokenPermission } from "@openmonetis/domain/api-tokens";
import {
  getAbandonedMcpConsentCutoff,
  getMcpRedirectHost,
  getUnusedMcpClientCutoff,
  hasMcpAccessTokenFormat,
  isLoopbackMcpRedirectUri,
  isRegisteredMcpRedirectUri,
  mcpAccessTokenPrefix,
  mcpReadScope,
  normalizeMcpClientName,
} from "@openmonetis/domain/mcp-connections";
import type {
  McpClientOutput,
  McpConnectionOutput,
  McpConnectionsOutput,
} from "@openmonetis/validators/mcp-connections";
import { notFound } from "../utils/errors";

const pruneIntervalInMilliseconds = 60 * 60 * 1_000;

type McpClientRecord = { name: string | null; redirectUris: string[] };

export type McpConnectionRecord = McpClientRecord & {
  id: string;
  connectedAt: Date;
  lastRenewedAt: Date;
  expiresAt: Date;
};

export type McpConnectionsRepository = {
  /** Finds who an access token speaks for, only while the person's approval still stands. */
  findActiveAccessToken(
    tokenDigest: string,
    required: { resource: string; scope: string },
    now: Date,
  ): Promise<{ userId: string } | null>;
  findEnabledClient(clientId: string): Promise<McpClientRecord | null>;
  listActiveForUser(userId: string, now: Date): Promise<McpConnectionRecord[]>;
  /** Ends the approval and everything issued from it atomically. */
  revokeForUser(id: string, userId: string, revokedAt: Date): Promise<boolean>;
  deleteExpired(now: Date, cutoffs: { abandonedConsent: Date; unusedClient: Date }): Promise<void>;
};

export type McpConnectionPrincipal = { userId: string; permission: ApiTokenPermission };

function toRedirectTarget(redirectUri: string) {
  return {
    redirectHost: getMcpRedirectHost(redirectUri),
    isLocalClient: isLoopbackMcpRedirectUri(redirectUri),
  };
}

function toDistinctRedirectTargets(redirectUris: string[]) {
  const targets = redirectUris.map(toRedirectTarget);
  return [...new Map(targets.map((target) => [target.redirectHost, target])).values()];
}

function toConnectionOutput(record: McpConnectionRecord): McpConnectionOutput {
  return {
    id: record.id,
    clientName: normalizeMcpClientName(record.name),
    redirectTargets: toDistinctRedirectTargets(record.redirectUris),
    connectedAt: record.connectedAt.toISOString(),
    lastRenewedAt: record.lastRenewedAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
  };
}

export function createMcpConnectionsService(
  repository: McpConnectionsRepository,
  options: {
    enabled: boolean;
    resource: string;
    digest: (token: string, kind: string) => string;
    now?: () => Date;
  },
) {
  const now = options.now ?? (() => new Date());
  let nextPruneAt = 0;

  return {
    async list(userId: string): Promise<McpConnectionsOutput> {
      const records = await repository.listActiveForUser(userId, now());
      return {
        serverUrl: options.enabled ? options.resource : null,
        connections: records.map(toConnectionOutput),
      };
    },

    async getClient(clientId: string, redirectUri: string): Promise<McpClientOutput> {
      const client = await repository.findEnabledClient(clientId);
      if (!client || !isRegisteredMcpRedirectUri(redirectUri, client.redirectUris)) {
        throw notFound("MCP client not found", "mcp_client_not_found");
      }
      return { clientName: normalizeMcpClientName(client.name), ...toRedirectTarget(redirectUri) };
    },

    async revoke(id: string, userId: string) {
      const revoked = await repository.revokeForUser(id, userId, now());
      if (!revoked) throw notFound("MCP connection not found", "mcp_connection_not_found");
      return { id };
    },

    /** The only scope is read-only, so a connection never gets more than a read token would. */
    async authenticate(rawToken: string): Promise<McpConnectionPrincipal | null> {
      if (!options.enabled || !hasMcpAccessTokenFormat(rawToken)) return null;
      const token = rawToken.slice(mcpAccessTokenPrefix.length);
      const record = await repository.findActiveAccessToken(
        options.digest(token, "access_token"),
        { resource: options.resource, scope: mcpReadScope },
        now(),
      );
      return record ? { userId: record.userId, permission: "read" } : null;
    },

    /** Cleans up at most once an hour; a failure here must not affect who triggered it. */
    async pruneWhenDue() {
      const startedAt = now();
      if (startedAt.getTime() < nextPruneAt) return;
      nextPruneAt = startedAt.getTime() + pruneIntervalInMilliseconds;
      try {
        await repository.deleteExpired(startedAt, {
          abandonedConsent: getAbandonedMcpConsentCutoff(startedAt),
          unusedClient: getUnusedMcpClientCutoff(startedAt),
        });
      } catch (error) {
        console.error("[MCP] Failed to delete expired connections", error);
      }
    },
  };
}

export type McpConnectionsService = ReturnType<typeof createMcpConnectionsService>;
