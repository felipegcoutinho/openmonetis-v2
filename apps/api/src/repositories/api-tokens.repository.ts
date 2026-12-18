import { apiTokens, db } from "@openmonetis/db";
import { and, count, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import type { ApiTokenRepository } from "../services/api-tokens.service";

export const apiTokensRepository: ApiTokenRepository = {
  async insertIfBelowActiveLimit(data, now, maximumActiveCount) {
    return db.transaction(async (transaction) => {
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${data.userId}:api-token-limit`}, 0))`,
      );
      const [row] = await transaction
        .select({ value: count() })
        .from(apiTokens)
        .where(
          and(
            eq(apiTokens.userId, data.userId),
            isNull(apiTokens.revokedAt),
            gt(apiTokens.expiresAt, now),
          ),
        );

      if (Number(row.value) >= maximumActiveCount) return null;

      const [record] = await transaction.insert(apiTokens).values(data).returning();
      return record ?? null;
    });
  },

  async replaceForUser(id, data, now) {
    return db.transaction(async (transaction) => {
      const [revoked] = await transaction
        .update(apiTokens)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(apiTokens.id, id),
            eq(apiTokens.userId, data.userId),
            isNull(apiTokens.revokedAt),
            gt(apiTokens.expiresAt, now),
          ),
        )
        .returning({ id: apiTokens.id });
      if (!revoked) return null;

      const [record] = await transaction.insert(apiTokens).values(data).returning();
      return record ?? null;
    });
  },

  async listActiveForUser(userId, now) {
    return db
      .select()
      .from(apiTokens)
      .where(
        and(
          eq(apiTokens.userId, userId),
          isNull(apiTokens.revokedAt),
          gt(apiTokens.expiresAt, now),
        ),
      )
      .orderBy(desc(apiTokens.createdAt));
  },

  async findActiveByDigest(tokenDigest, now) {
    const [record] = await db
      .select()
      .from(apiTokens)
      .where(
        and(
          eq(apiTokens.tokenDigest, tokenDigest),
          isNull(apiTokens.revokedAt),
          gt(apiTokens.expiresAt, now),
        ),
      )
      .limit(1);
    return record ?? null;
  },

  async touchLastUsed(id, usedAt) {
    const fiveMinutesAgo = new Date(usedAt.getTime() - 5 * 60 * 1_000);
    await db
      .update(apiTokens)
      .set({ lastUsedAt: usedAt, updatedAt: usedAt })
      .where(
        and(
          eq(apiTokens.id, id),
          or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, fiveMinutesAgo)),
        ),
      );
  },

  async revokeForUser(id, userId, revokedAt) {
    const [record] = await db
      .update(apiTokens)
      .set({ revokedAt, updatedAt: revokedAt })
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
      .returning({ id: apiTokens.id });
    return Boolean(record);
  },
};
