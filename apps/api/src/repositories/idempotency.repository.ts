import { db, idempotencyKeys } from "@openmonetis/db";
import { and, eq, gt, lte } from "drizzle-orm";
import type { IdempotencyRepository } from "../services/idempotency.service";

export const idempotencyRepository: IdempotencyRepository = {
  async findActive(userId, scope, key, now) {
    const [record] = await db
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.userId, userId),
          eq(idempotencyKeys.scope, scope),
          eq(idempotencyKeys.key, key),
          gt(idempotencyKeys.expiresAt, now),
        ),
      )
      .limit(1);
    return record ?? null;
  },

  async saveOrFindActive(data, now) {
    return db.transaction(async (transaction) => {
      await transaction
        .delete(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.userId, data.userId),
            eq(idempotencyKeys.scope, data.scope),
            eq(idempotencyKeys.key, data.key),
            lte(idempotencyKeys.expiresAt, now),
          ),
        );

      const [inserted] = await transaction
        .insert(idempotencyKeys)
        .values(data)
        .onConflictDoNothing({
          target: [idempotencyKeys.userId, idempotencyKeys.scope, idempotencyKeys.key],
        })
        .returning();

      if (inserted) return { stored: true, record: inserted };

      const [existing] = await transaction
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.userId, data.userId),
            eq(idempotencyKeys.scope, data.scope),
            eq(idempotencyKeys.key, data.key),
          ),
        )
        .limit(1);

      return { stored: false, record: existing ?? null };
    });
  },

  async deleteExpired(now) {
    await db.delete(idempotencyKeys).where(lte(idempotencyKeys.expiresAt, now));
  },
};
