import {
  db,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  verification,
} from "@openmonetis/db";
import { and, arrayContains, desc, eq, gt, isNull, lt, max, notExists, or, sql } from "drizzle-orm";
import type { McpConnectionsRepository } from "../services/mcp-connections.service";

const isEnabledClient = or(isNull(oauthClient.disabled), eq(oauthClient.disabled, false));

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deletes what could still give access to the person's data: approvals, tokens and also the codes
 * already approved but not exchanged yet, which would otherwise become new tokens after the revocation.
 * Without `clientId`, it covers every client.
 */
export async function deleteMcpAccess(transaction: Transaction, userId: string, clientId?: string) {
  const valueHas = (key: string, value: string) =>
    sql`strpos(${verification.value}, ${`${JSON.stringify(key)}:${JSON.stringify(value)}`}) > 0`;
  await transaction
    .delete(verification)
    .where(
      and(
        valueHas("type", "authorization_code"),
        valueHas("userId", userId),
        clientId ? valueHas("client_id", clientId) : undefined,
      ),
    );
  await transaction
    .delete(oauthConsent)
    .where(
      and(
        eq(oauthConsent.userId, userId),
        clientId ? eq(oauthConsent.clientId, clientId) : undefined,
      ),
    );
  await transaction
    .delete(oauthAccessToken)
    .where(
      and(
        eq(oauthAccessToken.userId, userId),
        clientId ? eq(oauthAccessToken.clientId, clientId) : undefined,
      ),
    );
  await transaction
    .delete(oauthRefreshToken)
    .where(
      and(
        eq(oauthRefreshToken.userId, userId),
        clientId ? eq(oauthRefreshToken.clientId, clientId) : undefined,
      ),
    );
}

export const mcpConnectionsRepository: McpConnectionsRepository = {
  async findActiveAccessToken(tokenDigest, { resource, scope }, now) {
    const [record] = await db
      .select({ userId: oauthConsent.userId })
      .from(oauthAccessToken)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthAccessToken.clientId))
      .innerJoin(
        oauthConsent,
        and(
          eq(oauthConsent.clientId, oauthAccessToken.clientId),
          eq(oauthConsent.userId, oauthAccessToken.userId),
        ),
      )
      .where(
        and(
          eq(oauthAccessToken.token, tokenDigest),
          isNull(oauthAccessToken.revoked),
          gt(oauthAccessToken.expiresAt, now),
          arrayContains(oauthAccessToken.resources, [resource]),
          arrayContains(oauthAccessToken.scopes, [scope]),
          arrayContains(oauthConsent.resources, [resource]),
          arrayContains(oauthConsent.scopes, [scope]),
          isEnabledClient,
        ),
      )
      .limit(1);
    return record?.userId ? { userId: record.userId } : null;
  },

  async findEnabledClient(clientId) {
    const [record] = await db
      .select({ name: oauthClient.name, redirectUris: oauthClient.redirectUris })
      .from(oauthClient)
      .where(and(eq(oauthClient.clientId, clientId), isEnabledClient))
      .limit(1);
    return record ?? null;
  },

  async listActiveForUser(userId, now) {
    const records = await db
      .select({
        id: oauthConsent.id,
        name: oauthClient.name,
        redirectUris: oauthClient.redirectUris,
        connectedAt: oauthConsent.createdAt,
        lastRenewedAt: max(oauthRefreshToken.createdAt),
        expiresAt: max(oauthRefreshToken.expiresAt),
      })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .innerJoin(
        oauthRefreshToken,
        and(
          eq(oauthRefreshToken.clientId, oauthConsent.clientId),
          eq(oauthRefreshToken.userId, oauthConsent.userId),
        ),
      )
      .where(
        and(
          eq(oauthConsent.userId, userId),
          isNull(oauthRefreshToken.revoked),
          gt(oauthRefreshToken.expiresAt, now),
        ),
      )
      .groupBy(oauthConsent.id, oauthClient.id)
      .orderBy(desc(oauthConsent.createdAt));
    return records.flatMap(({ lastRenewedAt, expiresAt, ...record }) =>
      lastRenewedAt && expiresAt ? [{ ...record, lastRenewedAt, expiresAt }] : [],
    );
  },

  async revokeForUser(id, userId, revokedAt) {
    return db.transaction(async (transaction) => {
      const [consent] = await transaction
        .delete(oauthConsent)
        .where(and(eq(oauthConsent.id, id), eq(oauthConsent.userId, userId)))
        .returning({ clientId: oauthConsent.clientId });
      if (!consent) return false;

      await deleteMcpAccess(transaction, userId, consent.clientId);
      // Restarts the period in which the same client can ask to connect again.
      await transaction
        .update(oauthClient)
        .set({ updatedAt: revokedAt })
        .where(eq(oauthClient.clientId, consent.clientId));
      return true;
    });
  },

  async deleteExpired(now, cutoffs) {
    await db.delete(oauthAccessToken).where(lt(oauthAccessToken.expiresAt, now));
    // A rotated token stays until it expires, because seeing it again reveals that it was stolen.
    await db.delete(oauthRefreshToken).where(lt(oauthRefreshToken.expiresAt, now));
    // Such an approval is in no list, so the person could not see or revoke it.
    await db.delete(oauthConsent).where(
      and(
        lt(oauthConsent.updatedAt, cutoffs.abandonedConsent),
        notExists(
          db
            .select({ id: oauthRefreshToken.id })
            .from(oauthRefreshToken)
            .where(
              and(
                eq(oauthRefreshToken.clientId, oauthConsent.clientId),
                eq(oauthRefreshToken.userId, oauthConsent.userId),
                isNull(oauthRefreshToken.revoked),
              ),
            ),
        ),
      ),
    );
    await db
      .delete(oauthClient)
      .where(
        and(
          lt(oauthClient.updatedAt, cutoffs.unusedClient),
          notExists(
            db
              .select({ id: oauthConsent.id })
              .from(oauthConsent)
              .where(eq(oauthConsent.clientId, oauthClient.clientId)),
          ),
        ),
      );
  },
};
